package com.charvix.service.taxes;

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
class TaxControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void configuredTaxIsAddedToSalesAndPurchaseTotalsAndPostedToSeparateAccounts() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = initializeChart(workspace);
        String revenueAccountId = accountId(accounts, "4000");
        String expenseAccountId = accountId(accounts, "5000");
        String salesTaxAccount = createAccount(workspace, "2250", "Sales tax payable", "LIABILITY");
        String purchaseTaxAccount = createAccount(workspace, "1410", "Recoverable purchase tax", "ASSET");
        String salesTaxCode = createTaxCode(workspace, "VAT-SALES", "Sales VAT", "SALES", salesTaxAccount);
        String purchaseTaxCode = createTaxCode(workspace, "VAT-PURCHASE", "Purchase VAT", "PURCHASE", purchaseTaxAccount);
        String customerId = createCustomer(workspace);
        String supplierId = createSupplier(workspace);

        JsonNode invoice = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/invoices", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "customerId":"%s",
                                          "issueDate":"2026-03-01",
                                          "dueDate":"2026-03-31",
                                          "lines":[
                                            {"revenueAccountId":"%s","description":"Consulting","quantity":1,"unitPrice":100,"taxCodeId":"%s"}
                                          ]
                                        }
                                        """.formatted(customerId, revenueAccountId, salesTaxCode)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(110.0))
                .andExpect(jsonPath("$.balanceDue").value(110.0))
                .andReturn().getResponse().getContentAsString());
        JsonNode quote = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/quotes", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "customerId":"%s",
                                          "issuedOn":"2026-03-01",
                                          "expiresOn":"2027-03-31",
                                          "lines":[
                                            {"revenueAccountId":"%s","description":"Quoted consulting","quantity":1,"unitPrice":100,"taxCodeId":"%s"}
                                          ]
                                        }
                                        """.formatted(customerId, revenueAccountId, salesTaxCode)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(110.0))
                .andReturn().getResponse().getContentAsString());
        mockMvc.perform(get("/v1/companies/{companyId}/reports/receivables", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].total").value(110.0))
                .andExpect(jsonPath("$[0].balanceDue").value(110.0));

        JsonNode bill = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/purchase-bills", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "supplierId":"%s",
                                          "issueDate":"2026-03-02",
                                          "dueDate":"2026-03-31",
                                          "lines":[
                                            {"expenseAccountId":"%s","description":"Equipment","quantity":1,"unitPrice":100,"taxCodeId":"%s"}
                                          ]
                                        }
                                        """.formatted(supplierId, expenseAccountId, purchaseTaxCode)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(110.0))
                .andExpect(jsonPath("$.balanceDue").value(110.0))
                .andReturn().getResponse().getContentAsString());
        mockMvc.perform(get("/v1/companies/{companyId}/reports/payables", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].total").value(110.0))
                .andExpect(jsonPath("$[0].balanceDue").value(110.0));
        mockMvc.perform(post("/v1/companies/{companyId}/purchase-bills/{billId}/returns",
                                workspace.companyId(), bill.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"returnedOn":"2026-03-15","reason":"Damaged equipment","amount":55}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.taxTotal").value(5.0));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
                                "/v1/companies/{companyId}/tax-codes/{taxCodeId}",
                                workspace.companyId(), salesTaxCode)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Sales VAT updated","rate":15,"accountId":"%s","active":true}
                                """.formatted(salesTaxAccount)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rate").value(15.0));
        mockMvc.perform(get("/v1/companies/{companyId}/invoices", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].total").value(110.0));
        mockMvc.perform(post("/v1/companies/{companyId}/quotes/{quoteId}/status",
                                workspace.companyId(), quote.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status":"SENT"}
                                """))
                .andExpect(status().isOk());
        mockMvc.perform(post("/v1/companies/{companyId}/quotes/{quoteId}/status",
                                workspace.companyId(), quote.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status":"ACCEPTED"}
                                """))
                .andExpect(status().isOk());
        mockMvc.perform(post("/v1/companies/{companyId}/quotes/{quoteId}/convert",
                                workspace.companyId(), quote.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"issueDate":"2026-03-22","dueDate":"2026-04-21"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(110.0));

        JsonNode trialBalance = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(-20.0, rowBalance(trialBalance, "2250"));
        assertEquals(5.0, rowBalance(trialBalance, "1410"));
        mockMvc.perform(get("/v1/companies/{companyId}/tax-codes", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        mockMvc.perform(post("/v1/companies/{companyId}/invoices/{invoiceId}/credit-notes",
                                workspace.companyId(), invoice.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "issuedOn":"2026-03-20",
                                  "reason":"Partial service credit",
                                  "revenueAccountId":"%s",
                                  "amount":11
                                }
                                """.formatted(revenueAccountId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amount").value(11.0))
                .andExpect(jsonPath("$.balanceDue").value(99.0));
        mockMvc.perform(get("/v1/companies/{companyId}/reports/tax-register", workspace.companyId())
                        .cookie(workspace.cookie())
                        .param("scope", "SALES")
                        .param("from", "2026-03-01")
                        .param("to", "2026-03-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].taxAmount").value(10.0))
                .andExpect(jsonPath("$[1].documentType").value("Credit note"))
                .andExpect(jsonPath("$[1].taxAmount").value(-1.0))
                .andExpect(jsonPath("$[2].taxAmount").value(10.0));
        mockMvc.perform(get("/v1/companies/{companyId}/reports/tax-register", workspace.companyId())
                        .cookie(workspace.cookie())
                        .param("scope", "PURCHASE")
                        .param("from", "2026-03-01")
                        .param("to", "2026-03-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].taxableAmount").value(100.0))
                .andExpect(jsonPath("$[0].taxAmount").value(10.0))
                .andExpect(jsonPath("$[1].taxableAmount").value(-50.0))
                .andExpect(jsonPath("$[1].taxAmount").value(-5.0));
        JsonNode balanceAfterCredit = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(-19.0, rowBalance(balanceAfterCredit, "2250"));

        mockMvc.perform(post("/v1/companies/{companyId}/purchase-bills", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "supplierId":"%s",
                                  "issueDate":"2026-03-02",
                                  "dueDate":"2026-03-31",
                                  "lines":[
                                    {"expenseAccountId":"%s","description":"Wrong tax scope","quantity":1,"unitPrice":100,"taxCodeId":"%s"}
                                  ]
                                }
                                """.formatted(supplierId, expenseAccountId, salesTaxCode)))
                .andExpect(status().isConflict());
    }

    @Test
    void taxCodeCreationRequiresMembershipAndTheRightPostingAccountType() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/tax-codes", workspace.companyId()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/v1/companies/{companyId}/tax-codes", UUID.randomUUID())
                        .cookie(workspace.cookie()))
                .andExpect(status().isForbidden());
        JsonNode accounts = initializeChart(workspace);
        mockMvc.perform(post("/v1/companies/{companyId}/tax-codes", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"code":"BAD-TAX","name":"Invalid account","scope":"SALES","rate":10,"accountId":"%s"}
                                """.formatted(accountId(accounts, "4000"))))
                .andExpect(status().isConflict());
    }

    private String createAccount(TestWorkspace workspace, String code, String name, String type) throws Exception {
        MvcResult result = mockMvc.perform(post("/v1/companies/{companyId}/accounts", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"code":"%s","name":"%s","accountType":"%s","cashBank":false}
                                """.formatted(code, name, type)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    private String createTaxCode(
            TestWorkspace workspace, String code, String name, String scope, String accountId
    ) throws Exception {
        MvcResult result = mockMvc.perform(post("/v1/companies/{companyId}/tax-codes", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"code":"%s","name":"%s","scope":"%s","rate":10,"accountId":"%s"}
                                """.formatted(code, name, scope, accountId)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    private String createCustomer(TestWorkspace workspace) throws Exception {
        MvcResult result = mockMvc.perform(post("/v1/companies/{companyId}/customers", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Tax customer"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    private String createSupplier(TestWorkspace workspace) throws Exception {
        MvcResult result = mockMvc.perform(post("/v1/companies/{companyId}/suppliers", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Tax supplier"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    private JsonNode initializeChart(TestWorkspace workspace) throws Exception {
        return objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private TestWorkspace createWorkspace() throws Exception {
        Cookie cookie = registerAndGetSessionCookie();
        MvcResult result = mockMvc.perform(post("/v1/companies")
                        .cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName":"Taxes %s",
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
        String email = "taxes-" + UUID.randomUUID() + "@example.test";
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

    private record TestWorkspace(Cookie cookie, String companyId) {}
}
