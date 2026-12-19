package com.charvix.service.personal;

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
import java.time.YearMonth;
import java.math.BigDecimal;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class PersonalFinanceControllerTest {
    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;

    @Test
    void personalTransactionsBudgetsAndGoalsArePrivateAndUpdateNetWorth() throws Exception {
        TestUser owner = createUser();
        TestUser other = createUser();
        String accountId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/accounts")
                        .cookie(owner.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Everyday account","accountType":"ASSET","openingBalance":1000}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/v1/personal/transactions").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accountId":"%s","transactionDate":"2026-12-10","direction":"INCOME",
                                 "amount":500,"category":"Salary","description":"December pay"}
                                """.formatted(accountId)))
                .andExpect(status().isCreated());
        mockMvc.perform(post("/v1/personal/transactions").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accountId":"%s","transactionDate":"2026-12-11","direction":"EXPENSE",
                                 "amount":125,"category":"Groceries","description":"Food shop"}
                                """.formatted(accountId)))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/v1/personal/budgets").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"monthStart":"2026-12-01","category":"Groceries","limitAmount":300}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.spent").value(125))
                .andExpect(jsonPath("$.remaining").value(175));
        String goalId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/goals").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Emergency fund","targetAmount":1000,"savedAmount":100,"dueDate":"2027-12-31"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        mockMvc.perform(put("/v1/personal/goals/{goalId}", goalId).cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"savedAmount\":250}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.savedAmount").value(250));
        mockMvc.perform(put("/v1/personal/goals/{goalId}", goalId).cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"savedAmount\":1200}"))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/personal/overview").cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.assets").value(1375))
                .andExpect(jsonPath("$.netWorth").value(1375))
                .andExpect(jsonPath("$.monthIncome").value(500))
                .andExpect(jsonPath("$.monthExpenses").value(125));
        mockMvc.perform(get("/v1/personal/accounts").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/v1/personal/transactions").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(put("/v1/personal/settings").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"currencyCode\":\"EUR\"}"))
                .andExpect(status().isConflict());
        assertNotEquals(owner.cookie().getValue(), other.cookie().getValue());
    }

    @Test
    void personalFinanceRequiresAuthentication() throws Exception {
        mockMvc.perform(get("/v1/personal/overview")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/v1/personal/accounts")).andExpect(status().isUnauthorized());
    }

    @Test
    void currencyCannotChangeAfterCreatingABudget() throws Exception {
        TestUser owner = createUser();
        mockMvc.perform(post("/v1/personal/budgets").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"monthStart":"2026-12-01","category":"Housing","limitAmount":900}
                                """))
                .andExpect(status().isCreated());

        mockMvc.perform(put("/v1/personal/settings").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"currencyCode\":\"EUR\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void recurringTransactionsRecordOnceWhenDueAndRemindersAreUserIsolated() throws Exception {
        TestUser owner = createUser();
        TestUser other = createUser();
        String accountId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/accounts")
                        .cookie(owner.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Scheduled expenses","accountType":"ASSET","openingBalance":500}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        LocalDate today = LocalDate.now();
        String recurringId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/recurring-transactions")
                        .cookie(owner.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accountId":"%s","startDate":"%s","direction":"EXPENSE","amount":45,
                                 "category":"Utilities","description":"Monthly utility bill","intervalMonths":1}
                                """.formatted(accountId, today)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();

        int nextDay = Math.min(today.getDayOfMonth(), YearMonth.from(today).plusMonths(1).lengthOfMonth());
        LocalDate nextRunDate = YearMonth.from(today).plusMonths(1).atDay(nextDay);
        mockMvc.perform(post("/v1/personal/recurring-transactions/{id}/record", recurringId)
                        .cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nextRunDate").value(nextRunDate.toString()));
        mockMvc.perform(post("/v1/personal/recurring-transactions/{id}/record", recurringId)
                        .cookie(owner.cookie()))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/personal/transactions").cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        mockMvc.perform(get("/v1/personal/recurring-transactions").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        String reminderId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/reminders")
                        .cookie(owner.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Review monthly bills","dueDate":"%s"}
                                """.formatted(today.plusDays(2))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        mockMvc.perform(get("/v1/personal/reminders").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(put("/v1/personal/reminders/{id}/complete", reminderId).cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completed").value(true));
    }

    @Test
    void creditCardTracksLiabilityWithoutStoringFullNumberAndIsUserIsolated() throws Exception {
        TestUser owner = createUser();
        TestUser other = createUser();
        String cardJson = mockMvc.perform(post("/v1/personal/cards").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"displayName":"Travel","issuer":"Sample Bank","lastFour":"4242",
                                 "creditLimit":1200,"statementDay":15,"paymentDueDay":28}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lastFour").value("4242"))
                .andExpect(jsonPath("$.availableCredit").value(1200))
                .andReturn().getResponse().getContentAsString();
        String cardAccountId = objectMapper.readTree(cardJson).get("accountId").asText();

        mockMvc.perform(post("/v1/personal/transactions").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accountId":"%s","transactionDate":"%s","direction":"EXPENSE",
                                 "amount":75,"category":"Travel","description":"Train ticket"}
                                """.formatted(cardAccountId, LocalDate.now())))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/v1/personal/cards").cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].outstandingBalance").value(75))
                .andExpect(jsonPath("$[0].availableCredit").value(1125));
        mockMvc.perform(get("/v1/personal/cards").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(post("/v1/personal/cards").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"displayName":"Unsafe card","issuer":"Sample Bank","lastFour":"12345678",
                                 "creditLimit":1000,"statementDay":15,"paymentDueDay":28}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void personalLoanCalculatesAndRecordsDueEmiWithUserIsolation() throws Exception {
        TestUser owner = createUser();
        TestUser other = createUser();
        String assetAccountId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/accounts")
                        .cookie(owner.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Loan payment cash","accountType":"ASSET","openingBalance":5000}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        String loanJson = mockMvc.perform(post("/v1/personal/loans").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Car loan","lender":"Sample Bank","principal":1000,
                                 "annualInterestRate":12,"termMonths":12,"firstPaymentDate":"%s",
                                 "proceedsAccountId":"%s"}
                                """.formatted(LocalDate.now(), assetAccountId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.outstandingPrincipal").value(1000))
                .andExpect(jsonPath("$.annualInterestRate").value(12))
                .andReturn().getResponse().getContentAsString();
        String loanId = objectMapper.readTree(loanJson).get("id").asText();
        BigDecimal monthlyPayment = objectMapper.readTree(loanJson).get("monthlyPayment").decimalValue();
        org.junit.jupiter.api.Assertions.assertEquals(new BigDecimal("88.8488"), monthlyPayment);

        mockMvc.perform(post("/v1/personal/loans/{id}/payments", loanId).cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"paymentAccountId":"%s"}
                                """.formatted(assetAccountId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outstandingPrincipal").value(921.1512))
                .andExpect(jsonPath("$.interestPaid").value(10))
                .andExpect(jsonPath("$.paymentsMade").value(1));
        mockMvc.perform(post("/v1/personal/loans/{id}/payments", loanId).cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"paymentAccountId":"%s"}
                                """.formatted(assetAccountId)))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/personal/loans").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/v1/personal/accounts").cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.name=='Loan - Car loan')].balance").value(921.1512));
    }

    @Test
    void personalLoanRequiresAnOwnedAssetAccountAndDueEmi() throws Exception {
        TestUser owner = createUser();
        TestUser other = createUser();
        String assetAccountId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/accounts")
                        .cookie(owner.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Loan savings","accountType":"ASSET","openingBalance":1000}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        String futureLoanId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/loans").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Future loan","lender":"Sample Bank","principal":1000,
                                 "annualInterestRate":0,"termMonths":10,"firstPaymentDate":"%s",
                                 "proceedsAccountId":"%s"}
                                """.formatted(LocalDate.now().plusDays(1), assetAccountId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        mockMvc.perform(post("/v1/personal/loans/{id}/payments", futureLoanId).cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"paymentAccountId":"%s"}
                                """.formatted(assetAccountId)))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/v1/personal/loans").cookie(owner.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Foreign proceeds","lender":"Sample Bank","principal":1000,
                                 "annualInterestRate":0,"termMonths":10,"firstPaymentDate":"%s",
                                 "proceedsAccountId":"%s"}
                                """.formatted(LocalDate.now(), "not-owned")))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/personal/loans").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void personalCsvImportIsValidatedIdempotentAndExportProtectsSpreadsheetFormulas() throws Exception {
        TestUser owner = createUser();
        TestUser other = createUser();
        String accountId = objectMapper.readTree(mockMvc.perform(post("/v1/personal/accounts")
                        .cookie(owner.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"CSV account","accountType":"ASSET","openingBalance":0}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        String csv = """
                account_id,transaction_date,direction,amount,category,description
                %s,2026-01-15,EXPENSE,12.50,Imported,Local cafe
                %s,2026-01-16,EXPENSE,4.25,Imported,"=SUM(1,2)"
                """.formatted(accountId, accountId);

        mockMvc.perform(post("/v1/personal/transactions/imports").cookie(owner.cookie())
                        .contentType("text/csv").content(csv))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.importedCount").value(2))
                .andExpect(jsonPath("$.duplicateFile").value(false));
        mockMvc.perform(post("/v1/personal/transactions/imports").cookie(owner.cookie())
                        .contentType("text/csv").content(csv))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.importedCount").value(2))
                .andExpect(jsonPath("$.duplicateFile").value(true));
        mockMvc.perform(get("/v1/personal/transactions").cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].description").value("=SUM(1,2)"));
        mockMvc.perform(get("/v1/personal/transactions/export").cookie(owner.cookie()))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("\"'=SUM(1,2)\"")));
        mockMvc.perform(get("/v1/personal/transactions/export").cookie(other.cookie()))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string("account_id,transaction_date,direction,amount,category,description\r\n"));
        mockMvc.perform(post("/v1/personal/transactions/imports").cookie(other.cookie())
                        .contentType("text/csv").content(csv))
                .andExpect(status().isConflict());
    }

    private TestUser createUser() throws Exception {
        String email = "personal-" + UUID.randomUUID() + "@example.test";
        MvcResult auth = mockMvc.perform(post("/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"correct-horse-battery"}
                                """.formatted(email)))
                .andExpect(status().isCreated()).andReturn();
        String setCookie = auth.getResponse().getHeaders("Set-Cookie").stream()
                .filter(header -> header.contains("Path=/v1;") && !header.contains("Max-Age=0"))
                .findFirst().orElseThrow();
        return new TestUser(new Cookie("CHARVIX_SESSION",
                setCookie.substring("CHARVIX_SESSION=".length(), setCookie.indexOf(';'))));
    }

    private record TestUser(Cookie cookie) {}
}
