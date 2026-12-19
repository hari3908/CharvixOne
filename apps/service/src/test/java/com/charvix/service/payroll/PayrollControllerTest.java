package com.charvix.service.payroll;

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
class PayrollControllerTest {
    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;

    @Test
    void payrollPostsGrossDeductionsAndNetThenPaysLiabilityOnce() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        String expenseId = accountId(accounts, "6100");
        String withholdingId = accountId(accounts, "2310");
        String payableId = accountId(accounts, "2300");
        String bankId = accountId(accounts, "1010");

        MvcResult employee = mockMvc.perform(post("/v1/companies/{companyId}/payroll/employees", workspace.companyId())
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"code":"EMP-01","name":"Payroll Test Employee","monthlyGrossPay":2400}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.monthlyGrossPay").value(2400))
                .andReturn();
        String employeeId = objectMapper.readTree(employee.getResponse().getContentAsString()).get("id").asText();

        MvcResult payroll = mockMvc.perform(post("/v1/companies/{companyId}/payroll/runs", workspace.companyId())
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reference":"PAY-202603","runDate":"2026-03-31",
                                 "payrollExpenseAccountId":"%s",
                                 "withholdingLiabilityAccountId":"%s",
                                 "wagesPayableAccountId":"%s",
                                 "lines":[{"employeeId":"%s","grossPay":2400,"deductions":300}]}
                                """.formatted(expenseId, withholdingId, payableId, employeeId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.grossTotal").value(2400))
                .andExpect(jsonPath("$.deductionTotal").value(300))
                .andExpect(jsonPath("$.netTotal").value(2100))
                .andExpect(jsonPath("$.status").value("UNPAID"))
                .andReturn();
        String runId = objectMapper.readTree(payroll.getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/v1/companies/{companyId}/payroll/runs/{runId}/pay", workspace.companyId(), runId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"paymentDate":"2026-04-15","fundingAccountId":"%s"}
                                """.formatted(bankId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"))
                .andExpect(jsonPath("$.paymentJournalId").isNotEmpty());

        mockMvc.perform(post("/v1/companies/{companyId}/payroll/runs/{runId}/pay", workspace.companyId(), runId)
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"paymentDate":"2026-04-15","fundingAccountId":"%s"}
                                """.formatted(bankId)))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/companies/{companyId}/journals", workspace.companyId()).cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    void payrollEndpointsRequireMembership() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/payroll/employees", workspace.companyId()))
                .andExpect(status().isUnauthorized());
    }

    private TestWorkspace createWorkspace() throws Exception {
        String email = "payroll-" + UUID.randomUUID() + "@example.test";
        MvcResult auth = mockMvc.perform(post("/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"correct-horse-battery"}
                                """.formatted(email)))
                .andExpect(status().isCreated()).andReturn();
        String setCookie = auth.getResponse().getHeaders("Set-Cookie").stream()
                .filter(header -> header.contains("Path=/v1;") && !header.contains("Max-Age=0"))
                .findFirst().orElseThrow();
        Cookie cookie = new Cookie("CHARVIX_SESSION",
                setCookie.substring("CHARVIX_SESSION=".length(), setCookie.indexOf(';')));
        MvcResult company = mockMvc.perform(post("/v1/companies").cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"companyName":"Payroll %s","branchName":"Main office",
                                 "currencyCode":"USD","financialYearStart":"2026-01-01"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated()).andReturn();
        return new TestWorkspace(cookie, objectMapper.readTree(company.getResponse().getContentAsString())
                .get("id").asText());
    }

    private String accountId(JsonNode accounts, String code) {
        for (JsonNode account : accounts) {
            if (account.get("code").asText().equals(code)) return account.get("id").asText();
        }
        throw new AssertionError("Default chart is missing account " + code);
    }

    private record TestWorkspace(Cookie cookie, String companyId) {}
}
