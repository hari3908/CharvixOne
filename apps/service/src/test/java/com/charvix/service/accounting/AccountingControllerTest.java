package com.charvix.service.accounting;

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

import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class AccountingControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void companySetupCreatesDefaultChartAndTenantCanReadIt() throws Exception {
        TestWorkspace workspace = createWorkspace();

        mockMvc.perform(get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(18))
                .andExpect(jsonPath("$[0].code").value("1000"))
                .andExpect(jsonPath("$[0].cashBank").value(true))
                .andExpect(jsonPath("$[0].system").value(true));

        mockMvc.perform(get("/v1/companies/{companyId}/accounts", workspace.companyId()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void companyCanCreateAnAccountAndDuplicateCodesAreRejected() throws Exception {
        TestWorkspace workspace = createWorkspace();
        String request = """
                {"code":"8999","name":"Equipment reserve","accountType":"ASSET","cashBank":false}
                """;

        mockMvc.perform(post("/v1/companies/{companyId}/accounts", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("8999"))
                .andExpect(jsonPath("$.name").value("Equipment reserve"))
                .andExpect(jsonPath("$.accountType").value("ASSET"))
                .andExpect(jsonPath("$.cashBank").value(false));

        mockMvc.perform(post("/v1/companies/{companyId}/accounts", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("An account with that code already exists."));
    }

    @Test
    void balancedJournalPostsAndFlowsIntoTrialBalanceAndLedger() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String cashId = accountId(accounts, "1000");
        String revenueId = accountId(accounts, "4000");

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reference": "OPEN-001",
                                  "entryDate": "2026-05-01",
                                  "description": "Initial service income",
                                  "lines": [
                                    {"accountId":"%s","description":"Deposit","debit":250.00,"credit":0},
                                    {"accountId":"%s","description":"Service income","debit":0,"credit":250.00}
                                  ]
                                }
                                """.formatted(cashId, revenueId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.reference").value("OPEN-001"))
                .andExpect(jsonPath("$.amount").value(250.0))
                .andExpect(jsonPath("$.lineCount").value(2));

        MvcResult trialResult = mockMvc.perform(get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode trialBalance = objectMapper.readTree(trialResult.getResponse().getContentAsString());
        assertEquals(250.0, rowAmount(trialBalance, "1000", "debits"));
        assertEquals(250.0, rowAmount(trialBalance, "4000", "credits"));
        assertEquals(0.0, rowAmount(trialBalance, "1000", "credits"));
        assertEquals(totalAmount(trialBalance, "debits"), totalAmount(trialBalance, "credits"));

        mockMvc.perform(get("/v1/companies/{companyId}/accounts/{accountId}/ledger", workspace.companyId(), cashId)
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].reference").value("OPEN-001"))
                .andExpect(jsonPath("$[0].runningBalance").value(250.0));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/profit-and-loss", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRevenue").value(250.0))
                .andExpect(jsonPath("$.totalExpenses").value(0.0))
                .andExpect(jsonPath("$.netProfit").value(250.0))
                .andExpect(jsonPath("$.revenue[0].code").value("4000"));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/balance-sheet", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAssets").value(250.0))
                .andExpect(jsonPath("$.totalLiabilitiesAndEquity").value(250.0))
                .andExpect(jsonPath("$.accumulatedEarnings").value(250.0))
                .andExpect(jsonPath("$.balanced").value(true));

        mockMvc.perform(get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].reference").value("OPEN-001"));

        String bankId = accountId(accounts, "1010");
        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reference": "BANK-TRANSFER-001",
                                  "entryDate": "2026-05-02",
                                  "description": "Move funds to bank",
                                  "lines": [
                                    {"accountId":"%s","debit":100,"credit":0},
                                    {"accountId":"%s","debit":0,"credit":100}
                                  ]
                                }
                                """.formatted(bankId, cashId)))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/v1/companies/{companyId}/reports/cash-flow", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openingCash").value(0.0))
                .andExpect(jsonPath("$.cashInflows").value(250.0))
                .andExpect(jsonPath("$.cashOutflows").value(0.0))
                .andExpect(jsonPath("$.closingCash").value(250.0))
                .andExpect(jsonPath("$.months[4].month").value("2026-05"))
                .andExpect(jsonPath("$.months[4].inflows").value(250.0));
    }

    @Test
    void unbalancedJournalIsRejectedWithoutPosting() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String cashId = accountId(accounts, "1000");
        String revenueId = accountId(accounts, "4000");

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reference": "BAD-001",
                                  "entryDate": "2026-05-01",
                                  "description": "Unbalanced test",
                                  "lines": [
                                    {"accountId":"%s","debit":250,"credit":0},
                                    {"accountId":"%s","debit":0,"credit":200}
                                  ]
                                }
                                """.formatted(cashId, revenueId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Total debits must equal total credits and be greater than zero."));

        mockMvc.perform(get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void accountingDataIsIsolatedByCompanyMembership() throws Exception {
        TestWorkspace workspace = createWorkspace();
        Cookie otherUser = registerAndGetSessionCookie();

        mockMvc.perform(get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(otherUser))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Company access denied"));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void chartInitializationIsIdempotent() throws Exception {
        TestWorkspace workspace = createWorkspace();

        mockMvc.perform(post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(18));

        mockMvc.perform(post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(18));
    }

    @Test
    void journalDateMustBeWithinActiveFinancialYear() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String cashId = accountId(accounts, "1000");
        String revenueId = accountId(accounts, "4000");

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(journalBody("OUT-OF-YEAR", "2027-01-01", cashId, revenueId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Entry date must fall within the active financial year."));

        mockMvc.perform(get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void journalReferenceMustBeUniqueWithinCompany() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String cashId = accountId(accounts, "1000");
        String revenueId = accountId(accounts, "4000");
        String journal = journalBody("UNIQUE-001", "2026-05-01", cashId, revenueId);

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(journal))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(journal))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("That journal reference is already in use."));

        mockMvc.perform(get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void journalReversalCreatesOneBalancedOppositeEntryAndCannotRepeat() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String cashId = accountId(accounts, "1000");
        String revenueId = accountId(accounts, "4000");
        String journalId = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/journals", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(journalBody("REVERSAL-SOURCE", "2026-05-01", cashId, revenueId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/v1/companies/{companyId}/journals/{journalId}/reverse", workspace.companyId(), journalId)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reversalDate":"2026-06-01","reason":"Correcting the original posting"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.entryKind").value("REVERSAL"))
                .andExpect(jsonPath("$.reference").value("REV-" + journalId.replace("-", "")));

        mockMvc.perform(post("/v1/companies/{companyId}/journals/{journalId}/reverse", workspace.companyId(), journalId)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reversalDate":"2026-06-02","reason":"Duplicate reversal attempt"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("This journal entry has already been reversed."));

        JsonNode trialBalance = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(0.0, rowAmount(trialBalance, "1000", "balance"));
        assertEquals(0.0, rowAmount(trialBalance, "4000", "balance"));

        JsonNode journals = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(2, journals.size());
        assertEquals(true, journalByReference(journals, "REVERSAL-SOURCE").get("reversed").asBoolean());
        assertEquals(true, journalByReference(journals, "REV-" + journalId.replace("-", "")).get("reversal").asBoolean());
    }

    @Test
    void reversalMustUseDateWithinActiveFinancialYear() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String journalId = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/journals", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(journalBody(
                                        "REVERSAL-DATE", "2026-05-01",
                                        accountId(accounts, "1000"), accountId(accounts, "4000")
                                )))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/v1/companies/{companyId}/journals/{journalId}/reverse", workspace.companyId(), journalId)
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reversalDate":"2027-01-01","reason":"Out of year"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Reversal date must fall within the active financial year."));
    }

    @Test
    void closingEndedFinancialYearTransfersEarningsAndCarriesBalancesForward() throws Exception {
        TestWorkspace workspace = createWorkspace(LocalDate.of(2024, 1, 1));
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts", workspace.companyId()).cookie(workspace.cookie()))
                .andReturn().getResponse().getContentAsString());
        String cashId = accountId(accounts, "1000");
        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(journalBody(
                                "CLOSE-TEST-001", "2024-05-01", cashId, accountId(accounts, "4000")
                        )))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/v1/companies/{companyId}/financial-year", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startsOn").value("2024-01-01"))
                .andExpect(jsonPath("$.endsOn").value("2024-12-31"));

        mockMvc.perform(post("/v1/companies/{companyId}/financial-year/close", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.retainedEarningsTransfer").value(250.0))
                .andExpect(jsonPath("$.activeStartsOn").value("2025-01-01"))
                .andExpect(jsonPath("$.activeEndsOn").value("2025-12-31"));

        JsonNode trialBalance = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(250.0, rowAmount(trialBalance, "1000", "balance"));
        assertEquals(-250.0, rowAmount(trialBalance, "3100", "balance"));
        assertEquals(0.0, rowAmount(trialBalance, "4000", "balance"));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/balance-sheet", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAssets").value(250.0))
                .andExpect(jsonPath("$.totalLiabilitiesAndEquity").value(250.0))
                .andExpect(jsonPath("$.balanced").value(true));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/cash-flow", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openingCash").value(250.0))
                .andExpect(jsonPath("$.closingCash").value(250.0));

        JsonNode cashLedger = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/accounts/{accountId}/ledger", workspace.companyId(), cashId)
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(true, cashLedger.get(0).get("openingBalance").asBoolean());
        assertEquals(250.0, cashLedger.get(0).get("runningBalance").asDouble());
    }

    @Test
    void futureFinancialYearCannotBeClosed() throws Exception {
        TestWorkspace workspace = createWorkspace(LocalDate.of(LocalDate.now().getYear() + 1, 1, 1));
        mockMvc.perform(post("/v1/companies/{companyId}/financial-year/close", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("A financial year can only be closed on or after its end date."));
    }

    private TestWorkspace createWorkspace() throws Exception {
        return createWorkspace(LocalDate.of(2026, 1, 1));
    }

    private TestWorkspace createWorkspace(LocalDate financialYearStart) throws Exception {
        Cookie cookie = registerAndGetSessionCookie();
        MvcResult result = mockMvc.perform(post("/v1/companies")
                        .cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Accounting %s",
                                  "branchName": "Main office",
                                  "currencyCode": "USD",
                                  "financialYearStart": "%s"
                                }
                                """.formatted(UUID.randomUUID(), financialYearStart)))
                .andExpect(status().isCreated())
                .andReturn();
        String companyId = objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
        return new TestWorkspace(cookie, companyId);
    }

    private Cookie registerAndGetSessionCookie() throws Exception {
        String email = "accounting-" + UUID.randomUUID() + "@example.test";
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

    private double rowAmount(JsonNode rows, String code, String field) {
        for (JsonNode row : rows) {
            if (row.get("code").asText().equals(code)) return row.get(field).asDouble();
        }
        throw new AssertionError("Trial balance is missing account code " + code);
    }

    private double totalAmount(JsonNode rows, String field) {
        double total = 0;
        for (JsonNode row : rows) total += row.get(field).asDouble();
        return total;
    }

    private JsonNode journalByReference(JsonNode journals, String reference) {
        for (JsonNode journal : journals) {
            if (journal.get("reference").asText().equals(reference)) return journal;
        }
        throw new AssertionError("Journal list is missing reference " + reference);
    }

    private String journalBody(String reference, String entryDate, String cashId, String revenueId) {
        return """
                {
                  "reference": "%s",
                  "entryDate": "%s",
                  "description": "Test journal",
                  "lines": [
                    {"accountId":"%s","description":"Deposit","debit":250.00,"credit":0},
                    {"accountId":"%s","description":"Service income","debit":0,"credit":250.00}
                  ]
                }
                """.formatted(reference, entryDate, cashId, revenueId);
    }

    private record TestWorkspace(Cookie cookie, String companyId) {}
}
