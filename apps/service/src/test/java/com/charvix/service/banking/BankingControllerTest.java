package com.charvix.service.banking;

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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class BankingControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void bankStatementMatchesOnlyAnExactUnmatchedPostedBookTransaction() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = initializeChart(workspace);
        String bankGlAccountId = accountId(accounts, "1000");
        String incomeAccountId = accountId(accounts, "4000");

        JsonNode bankAccount = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/bank-accounts", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"accountId":"%s","displayName":"Operating account","accountLastFour":"1234"}
                                        """.formatted(bankGlAccountId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.displayName").value("Operating account"))
                .andReturn().getResponse().getContentAsString());

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reference":"BANK-RECEIPT-1",
                                  "entryDate":"2026-03-15",
                                  "description":"Customer payment",
                                  "lines":[
                                    {"accountId":"%s","description":"Deposit","debit":100,"credit":0},
                                    {"accountId":"%s","description":"Sales receipt","debit":0,"credit":100}
                                  ]
                                }
                                """.formatted(bankGlAccountId, incomeAccountId)))
                .andExpect(status().isCreated());

        JsonNode candidates = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/bank-accounts/{bankAccountId}/unmatched-book-transactions",
                                workspace.companyId(), bankAccount.get("id").asText())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].amount").value(100.0))
                .andReturn().getResponse().getContentAsString());
        String journalLineId = candidates.get(0).get("journalLineId").asText();

        JsonNode statementLine = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/bank-accounts/{bankAccountId}/statement-lines",
                                workspace.companyId(), bankAccount.get("id").asText())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"transactionDate":"2026-03-15","description":"Customer deposit","reference":"DEP-1","amount":100}
                                        """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.reconciled").value(false))
                .andReturn().getResponse().getContentAsString());

        mockMvc.perform(post("/v1/companies/{companyId}/bank-statement-lines/{statementLineId}/match",
                                workspace.companyId(), statementLine.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"journalLineId":"%s"}
                                """.formatted(journalLineId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reconciled").value(true))
                .andExpect(jsonPath("$.journalReference").value("BANK-RECEIPT-1"));

        mockMvc.perform(post("/v1/companies/{companyId}/bank-statement-lines/{statementLineId}/match",
                                workspace.companyId(), statementLine.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"journalLineId":"%s"}
                                """.formatted(journalLineId)))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/companies/{companyId}/bank-accounts", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].statementLineCount").value(1))
                .andExpect(jsonPath("$[0].reconciledCount").value(1));
        mockMvc.perform(get("/v1/companies/{companyId}/bank-accounts/{bankAccountId}/unmatched-book-transactions",
                                workspace.companyId(), bankAccount.get("id").asText())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void bankingEndpointsRequireCompanyMembershipAndRejectZeroStatementAmounts() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/bank-accounts", workspace.companyId()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/v1/companies/{companyId}/bank-accounts", UUID.randomUUID())
                        .cookie(workspace.cookie()))
                .andExpect(status().isForbidden());

        JsonNode accounts = initializeChart(workspace);
        JsonNode bankAccount = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/bank-accounts", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"accountId":"%s","displayName":"Operating account","accountLastFour":"1234"}
                                        """.formatted(accountId(accounts, "1000"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
        mockMvc.perform(post("/v1/companies/{companyId}/bank-accounts/{bankAccountId}/statement-lines",
                                workspace.companyId(), bankAccount.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"transactionDate":"2026-03-15","description":"Invalid zero amount","amount":0}
                                """))
                .andExpect(status().isConflict());
    }

    @Test
    void statementCsvImportAddsRowsAtomicallyAndRejectsDuplicateFiles() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = initializeChart(workspace);
        JsonNode bankAccount = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/bank-accounts", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"accountId":"%s","displayName":"Operating account","accountLastFour":"1234"}
                                        """.formatted(accountId(accounts, "1000"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
        String path = "/v1/companies/" + workspace.companyId() + "/bank-accounts/"
                + bankAccount.get("id").asText() + "/statement-imports";
        String csv = """
                date,description,reference,amount
                2026-03-15,"Customer, deposit",DEP-1,100.00
                2026-03-16,Monthly fee,FEE-1,-12.50
                """;

        mockMvc.perform(post(path)
                        .cookie(workspace.cookie())
                        .param("fileName", "march.csv")
                        .contentType("text/csv")
                        .content(csv))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.importedLineCount").value(2));
        mockMvc.perform(get("/v1/companies/{companyId}/bank-accounts/{bankAccountId}/statement-lines",
                                workspace.companyId(), bankAccount.get("id").asText())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[1].description").value("Customer, deposit"));
        mockMvc.perform(post(path)
                        .cookie(workspace.cookie())
                        .param("fileName", "march.csv")
                        .contentType("text/csv")
                        .content(csv))
                .andExpect(status().isConflict());
        mockMvc.perform(post(path)
                        .cookie(workspace.cookie())
                        .param("fileName", "invalid.csv")
                        .contentType("text/csv")
                        .content("date,description,amount\n2026-03-17,Invalid,not-money\n"))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/companies/{companyId}/bank-accounts/{bankAccountId}/statement-lines",
                                workspace.companyId(), bankAccount.get("id").asText())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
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
                                  "companyName":"Banking %s",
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
        String email = "banking-" + UUID.randomUUID() + "@example.test";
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

    private record TestWorkspace(Cookie cookie, String companyId) {}
}
