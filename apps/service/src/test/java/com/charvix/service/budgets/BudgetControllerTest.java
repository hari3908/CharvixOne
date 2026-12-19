package com.charvix.service.budgets;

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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class BudgetControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void budgetComparesMonthlyTargetsWithPostedActualsAndRejectsDuplicateLines() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String cashId = accountId(accounts, "1000");
        String expenseId = accountId(accounts, "6000");

        String budgetBody = """
                {
                  "name":"Operating plan",
                  "lines":[
                    {"accountId":"%s","periodStart":"2026-03-01","amount":200.00}
                  ]
                }
                """.formatted(expenseId);
        mockMvc.perform(post("/v1/companies/{companyId}/budgets", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(budgetBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Operating plan"))
                .andExpect(jsonPath("$.lines.length()").value(1))
                .andExpect(jsonPath("$.lines[0].budgetAmount").value(200.0))
                .andExpect(jsonPath("$.lines[0].actualAmount").value(0.0));

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reference":"BUDGET-ACTUAL",
                                  "entryDate":"2026-03-15",
                                  "description":"Monthly rent",
                                  "lines":[
                                    {"accountId":"%s","description":"Rent","debit":75,"credit":0},
                                    {"accountId":"%s","description":"Cash","debit":0,"credit":75}
                                  ]
                                }
                                """.formatted(expenseId, cashId)))
                .andExpect(status().isCreated());

        JsonNode plans = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/budgets", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andReturn().getResponse().getContentAsString());
        assertEquals(75.0, plans.get(0).get("lines").get(0).get("actualAmount").asDouble());
        assertEquals(125.0, plans.get(0).get("lines").get(0).get("variance").asDouble());

        String updatedBudget = """
                {
                  "name":"Operating plan",
                  "lines":[
                    {"accountId":"%s","periodStart":"2026-03-01","amount":120.00}
                  ]
                }
                """.formatted(expenseId);
        mockMvc.perform(put("/v1/companies/{companyId}/budgets/{budgetId}",
                                workspace.companyId(), plans.get(0).get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatedBudget))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lines[0].budgetAmount").value(120.0))
                .andExpect(jsonPath("$.lines[0].actualAmount").value(75.0))
                .andExpect(jsonPath("$.lines[0].variance").value(45.0));

        mockMvc.perform(post("/v1/companies/{companyId}/budgets", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(budgetBody))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("A budget with that name already exists for the active financial year."));
    }

    @Test
    void budgetEndpointsRequireCompanyMembership() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/budgets", workspace.companyId()))
                .andExpect(status().isUnauthorized());
    }

    private TestWorkspace createWorkspace() throws Exception {
        String email = "budget-" + UUID.randomUUID() + "@example.test";
        MvcResult auth = mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"correct-horse-battery"}
                                """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn();
        String setCookie = auth.getResponse().getHeaders("Set-Cookie").stream()
                .filter(header -> header.contains("Path=/v1;") && !header.contains("Max-Age=0"))
                .findFirst()
                .orElseThrow();
        Cookie cookie = new Cookie(
                "CHARVIX_SESSION",
                setCookie.substring("CHARVIX_SESSION=".length(), setCookie.indexOf(';'))
        );
        MvcResult company = mockMvc.perform(post("/v1/companies")
                        .cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName":"Budget %s",
                                  "branchName":"Main office",
                                  "currencyCode":"USD",
                                  "financialYearStart":"2026-01-01"
                                }
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated())
                .andReturn();
        String companyId = objectMapper.readTree(company.getResponse().getContentAsString())
                .get("id").asText();
        return new TestWorkspace(cookie, companyId);
    }

    private String accountId(JsonNode accounts, String code) {
        for (JsonNode account : accounts) {
            if (account.get("code").asText().equals(code)) return account.get("id").asText();
        }
        throw new AssertionError("Default chart is missing account code " + code);
    }

    private record TestWorkspace(Cookie cookie, String companyId) {}
}
