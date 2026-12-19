package com.charvix.service.purchases;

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
class PurchasesControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void billAndPartialPaymentPostToLedgerAndUpdatePayables() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String expenseId = accountId(accounts, "5000");
        String bankId = accountId(accounts, "1000");

        JsonNode supplier = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/suppliers", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"name":"Northwind Supplies","email":"ap@example.test"}
                                        """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.active").value(true))
                .andReturn().getResponse().getContentAsString());

        JsonNode bill = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/purchase-bills", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "supplierId":"%s",
                                          "issueDate":"2026-03-01",
                                          "dueDate":"2026-03-31",
                                          "supplierReference":"SUP-100",
                                          "lines":[
                                            {"expenseAccountId":"%s","description":"Office supplies","quantity":2,"unitPrice":50}
                                          ]
                                        }
                                        """.formatted(supplier.get("id").asText(), expenseId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.billNumber").value(org.hamcrest.Matchers.startsWith("BILL-")))
                .andExpect(jsonPath("$.total").value(100.0))
                .andExpect(jsonPath("$.balanceDue").value(100.0))
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andReturn().getResponse().getContentAsString());

        mockMvc.perform(get("/v1/companies/{companyId}/reports/payables", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].balanceDue").value(100.0));

        mockMvc.perform(post("/v1/companies/{companyId}/purchase-bills/{billId}/payments",
                                workspace.companyId(), bill.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"cashAccountId":"%s","paidOn":"2026-03-10","amount":25}
                                """.formatted(bankId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.balanceDue").value(75.0))
                .andExpect(jsonPath("$.status").value("PARTIAL"));

        mockMvc.perform(get("/v1/companies/{companyId}/purchase-bills", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].balanceDue").value(75.0));
        mockMvc.perform(get("/v1/companies/{companyId}/reports/payables", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].amountPaid").value(25.0))
                .andExpect(jsonPath("$[0].balanceDue").value(75.0));

        JsonNode trialBalance = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(100.0, rowBalance(trialBalance, "5000"));
        assertEquals(-75.0, rowBalance(trialBalance, "2000"));
        assertEquals(-25.0, rowBalance(trialBalance, "1000"));

        JsonNode journals = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/journals", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        JsonNode billJournal = journalByReference(journals, bill.get("billNumber").asText());
        mockMvc.perform(post("/v1/companies/{companyId}/journals/{journalId}/reverse",
                                workspace.companyId(), billJournal.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reversalDate":"2026-03-12","reason":"Keep supplier balance aligned"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Purchase document journals must be corrected through purchase workflows."));
    }

    @Test
    void purchaseEndpointsRequireCompanyMembership() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/suppliers", workspace.companyId()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/v1/companies/{companyId}/suppliers", UUID.randomUUID())
                        .cookie(workspace.cookie()))
                .andExpect(status().isForbidden());
    }

    @Test
    void purchaseOrderConvertsToBillAndReturnReducesPayableAndExpense() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String expenseId = accountId(accounts, "5000");
        JsonNode supplier = objectMapper.readTree(mockMvc.perform(
                post("/v1/companies/{companyId}/suppliers", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Order supplier\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
        JsonNode order = objectMapper.readTree(mockMvc.perform(
                post("/v1/companies/{companyId}/purchase-orders", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "supplierId":"%s",
                                  "orderedOn":"2026-03-01",
                                  "expectedOn":"2026-03-15",
                                  "lines":[
                                    {"expenseAccountId":"%s","description":"Office supplies","quantity":2,"unitPrice":50}
                                  ]
                                }
                                """.formatted(supplier.get("id").asText(), expenseId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.total").value(100.0))
                .andReturn().getResponse().getContentAsString());
        JsonNode bill = objectMapper.readTree(mockMvc.perform(
                post("/v1/companies/{companyId}/purchase-bills", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "supplierId":"%s",
                                  "issueDate":"2026-03-02",
                                  "dueDate":"2026-03-31",
                                  "purchaseOrderId":"%s",
                                  "lines":[
                                    {"expenseAccountId":"%s","description":"Office supplies","quantity":2,"unitPrice":50}
                                  ]
                                }
                                """.formatted(supplier.get("id").asText(), order.get("id").asText(), expenseId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
        mockMvc.perform(get("/v1/companies/{companyId}/purchase-orders", workspace.companyId())
                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("BILLED"))
                .andExpect(jsonPath("$[0].billNumber").value(bill.get("billNumber").asText()));
        mockMvc.perform(post("/v1/companies/{companyId}/purchase-bills/{billId}/returns",
                        workspace.companyId(), bill.get("id").asText())
                .cookie(workspace.cookie())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"returnedOn":"2026-03-10","reason":"Damaged goods","amount":40}
                        """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amount").value(40.0));
        mockMvc.perform(get("/v1/companies/{companyId}/reports/payables", workspace.companyId())
                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].balanceDue").value(60.0));
        JsonNode trialBalance = objectMapper.readTree(mockMvc.perform(
                get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(60.0, rowBalance(trialBalance, "5000"));
        assertEquals(-60.0, rowBalance(trialBalance, "2000"));
    }

    private TestWorkspace createWorkspace() throws Exception {
        Cookie cookie = registerAndGetSessionCookie();
        MvcResult result = mockMvc.perform(post("/v1/companies")
                        .cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName":"Purchases %s",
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

    private Cookie registerAndGetSessionCookie() throws Exception {
        String email = "purchases-" + UUID.randomUUID() + "@example.test";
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
