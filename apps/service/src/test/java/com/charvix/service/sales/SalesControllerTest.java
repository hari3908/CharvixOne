package com.charvix.service.sales;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SalesControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void healthEndpointIsAvailableWithoutAuthentication() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void invoiceAndReceiptsPostBalancedEntriesAndUpdateReceivables() throws Exception {
        TestWorkspace workspace = createWorkspace();
        String customerId = createCustomer(workspace);
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String revenueId = accountId(accounts, "4000");
        String cashId = accountId(accounts, "1000");

        MvcResult invoiceResult = mockMvc.perform(post("/v1/companies/{companyId}/invoices", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "customerId":"%s",
                                  "issueDate":"2026-03-01",
                                  "dueDate":"2026-03-31",
                                  "notes":"Design services",
                                  "lines":[
                                    {"revenueAccountId":"%s","description":"Design work","quantity":2,"unitPrice":50}
                                  ]
                                }
                                """.formatted(customerId, revenueId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.invoiceNumber").value(org.hamcrest.Matchers.startsWith("INV-")))
                .andExpect(jsonPath("$.total").value(100.0))
                .andExpect(jsonPath("$.balanceDue").value(100.0))
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andReturn();
        JsonNode invoice = objectMapper.readTree(invoiceResult.getResponse().getContentAsString());
        String invoiceId = invoice.get("id").asText();
        JsonNode journals = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String invoiceJournalId = journalByReference(journals, invoice.get("invoiceNumber").asText()).get("id").asText();
        mockMvc.perform(post("/v1/companies/{companyId}/journals/{journalId}/reverse",
                                workspace.companyId(), invoiceJournalId)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reversalDate":"2026-03-12","reason":"Keep sales subledger aligned"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Sales document journals must be corrected through sales workflows."));

        mockMvc.perform(post("/v1/companies/{companyId}/invoices/{invoiceId}/receipts", workspace.companyId(), invoiceId)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"cashAccountId":"%s","receivedOn":"2026-03-10","amount":40}
                                """.formatted(cashId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.balanceDue").value(60.0))
                .andExpect(jsonPath("$.status").value("PARTIAL"));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/receivables", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].balanceDue").value(60.0));

        mockMvc.perform(post("/v1/companies/{companyId}/invoices/{invoiceId}/receipts", workspace.companyId(), invoiceId)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"cashAccountId":"%s","receivedOn":"2026-03-11","amount":60}
                                """.formatted(cashId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.balanceDue").value(0.0))
                .andExpect(jsonPath("$.status").value("PAID"));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/receivables", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());

        JsonNode trialBalance = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(100.0, rowBalance(trialBalance, "1000"));
        assertEquals(0.0, rowBalance(trialBalance, "1100"));
        assertEquals(-100.0, rowBalance(trialBalance, "4000"));
    }

    @Test
    void invoiceRejectsAReceiptGreaterThanTheOutstandingBalance() throws Exception {
        TestWorkspace workspace = createWorkspace();
        String customerId = createCustomer(workspace);
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String invoiceId = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/invoices", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "customerId":"%s",
                                          "issueDate":"2026-03-01",
                                          "dueDate":"2026-03-31",
                                          "lines":[
                                            {"revenueAccountId":"%s","description":"Service","quantity":1,"unitPrice":25}
                                          ]
                                        }
                                        """.formatted(customerId, accountId(accounts, "4000"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/v1/companies/{companyId}/invoices/{invoiceId}/receipts", workspace.companyId(), invoiceId)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"cashAccountId":"%s","receivedOn":"2026-03-10","amount":30}
                                """.formatted(accountId(accounts, "1000"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Receipt amount must be greater than zero and no more than the balance due."));

        mockMvc.perform(get("/v1/companies/{companyId}/invoices", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].balanceDue").value(25.0));
    }

    @Test
    void quoteCreditsRefundsAndCustomerAdvancesKeepInvoiceBalanceConsistent() throws Exception {
        TestWorkspace workspace = createWorkspace();
        String customerId = createCustomer(workspace);
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String revenueId = accountId(accounts, "4000");
        String cashId = accountId(accounts, "1000");

        JsonNode quote = objectMapper.readTree(mockMvc.perform(post("/v1/companies/{companyId}/quotes", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "customerId":"%s",
                                  "issuedOn":"2026-12-01",
                                  "expiresOn":"2026-12-31",
                                  "lines":[{"revenueAccountId":"%s","description":"Consulting","quantity":1,"unitPrice":100}]
                                }
                                """.formatted(customerId, revenueId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andReturn().getResponse().getContentAsString());
        String quoteId = quote.get("id").asText();
        mockMvc.perform(post("/v1/companies/{companyId}/quotes/{quoteId}/status", workspace.companyId(), quoteId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SENT\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("SENT"));
        mockMvc.perform(post("/v1/companies/{companyId}/quotes/{quoteId}/status", workspace.companyId(), quoteId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"ACCEPTED\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACCEPTED"));
        JsonNode invoice = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/quotes/{quoteId}/convert", workspace.companyId(), quoteId)
                                .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                                .content("{\"issueDate\":\"2026-12-01\",\"dueDate\":\"2026-12-31\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.total").value(100.0))
                .andReturn().getResponse().getContentAsString());
        String invoiceId = invoice.get("id").asText();

        JsonNode creditNote = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/invoices/{invoiceId}/credit-notes",
                                workspace.companyId(), invoiceId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"issuedOn":"2026-12-05","reason":"Service adjustment","revenueAccountId":"%s","amount":10}
                                """.formatted(revenueId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.balanceDue").value(90.0))
                .andReturn().getResponse().getContentAsString());
        JsonNode journalsAfterCredit = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        String creditJournalId = journalByReference(
                journalsAfterCredit, creditNote.get("creditNoteNumber").asText()).get("id").asText();
        mockMvc.perform(post("/v1/companies/{companyId}/journals/{journalId}/reverse",
                                workspace.companyId(), creditJournalId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reversalDate":"2026-12-06","reason":"Keep sales subledger aligned"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Sales document journals must be corrected through sales workflows."));
        JsonNode receipt = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/invoices/{invoiceId}/receipts", workspace.companyId(), invoiceId)
                                .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"cashAccountId":"%s","receivedOn":"2026-12-10","amount":40}
                                        """.formatted(cashId)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.balanceDue").value(50.0))
                .andReturn().getResponse().getContentAsString());
        mockMvc.perform(post("/v1/companies/{companyId}/receipts/{receiptId}/refunds",
                                workspace.companyId(), receipt.get("id").asText())
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"refundedOn":"2026-12-12","cashAccountId":"%s","amount":5}
                                """.formatted(cashId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.refundable").value(35.0));

        mockMvc.perform(post("/v1/companies/{companyId}/customers/{customerId}/advances",
                                workspace.companyId(), customerId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"receivedOn":"2026-12-14","cashAccountId":"%s","amount":20}
                                """.formatted(cashId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.available").value(20.0));
        JsonNode advances = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/customer-advances", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        mockMvc.perform(post("/v1/companies/{companyId}/invoices/{invoiceId}/advance-applications",
                                workspace.companyId(), invoiceId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"advanceId":"%s","amount":15}
                                """.formatted(advances.get(0).get("id").asText())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.balanceDue").value(40.0));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/receivables", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].balanceDue").value(40.0));

        JsonNode recurring = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/recurring-invoices", workspace.companyId())
                                .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "customerId":"%s",
                                          "name":"Monthly support",
                                          "nextIssueOn":"2026-12-15",
                                          "intervalMonths":1,
                                          "dueDays":15,
                                          "lines":[{"revenueAccountId":"%s","description":"Support","quantity":1,"unitPrice":12}]
                                        }
                                        """.formatted(customerId, revenueId)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.active").value(true))
                .andReturn().getResponse().getContentAsString());
        String recurringId = recurring.get("id").asText();
        mockMvc.perform(post("/v1/companies/{companyId}/recurring-invoices/{recurringId}/issue",
                                workspace.companyId(), recurringId)
                        .cookie(workspace.cookie()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(12.0));
        mockMvc.perform(post("/v1/companies/{companyId}/recurring-invoices/{recurringId}/active",
                                workspace.companyId(), recurringId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"active\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
    }

    private TestWorkspace createWorkspace() throws Exception {
        Cookie cookie = registerAndGetSessionCookie();
        MvcResult result = mockMvc.perform(post("/v1/companies")
                        .cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName":"Sales %s",
                                  "branchName":"Main office",
                                  "currencyCode":"USD",
                                  "financialYearStart":"2026-01-01"
                                }
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated())
                .andReturn();
        String companyId = objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
        return new TestWorkspace(cookie, companyId);
    }

    private String createCustomer(TestWorkspace workspace) throws Exception {
        MvcResult result = mockMvc.perform(post("/v1/companies/{companyId}/customers", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Northwind Studio","email":"billing@example.test","phone":"","billingAddress":""}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Northwind Studio"))
                .andReturn();
        String customerId = objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
        mockMvc.perform(get("/v1/companies/{companyId}/customers", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        return customerId;
    }

    private Cookie registerAndGetSessionCookie() throws Exception {
        String email = "sales-" + UUID.randomUUID() + "@example.test";
        MvcResult result = mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"correct-horse-battery"}
                                """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn();
        String setCookie = result.getResponse().getHeaders("Set-Cookie").stream()
                .filter(header -> header.contains("Path=/v1;") && !header.contains("Max-Age=0"))
                .findFirst()
                .orElseThrow();
        String token = setCookie.substring("CHARVIX_SESSION=".length(), setCookie.indexOf(';'));
        return new Cookie("CHARVIX_SESSION", token);
    }

    private String accountId(JsonNode accounts, String code) {
        for (JsonNode account : accounts) {
            if (account.get("code").asText().equals(code)) return account.get("id").asText();
        }
        throw new AssertionError("Default chart is missing account code " + code);
    }

    private double rowBalance(JsonNode rows, String code) {
        for (JsonNode row : rows) {
            if (row.get("code").asText().equals(code)) return row.get("balance").asDouble();
        }
        throw new AssertionError("Trial balance is missing account code " + code);
    }

    private JsonNode journalByReference(JsonNode journals, String reference) {
        for (JsonNode journal : journals) {
            if (journal.get("reference").asText().equals(reference)) return journal;
        }
        throw new AssertionError("Journal list is missing reference " + reference);
    }

    private record TestWorkspace(Cookie cookie, String companyId) {}
}
