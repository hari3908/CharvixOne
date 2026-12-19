package com.charvix.service.projects;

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
class ProjectAccountingControllerTest {
    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;

    @Test
    void journalLinesCanBeAllocatedAndReportedByCompanyProjectAndCostCentre() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        String expenseId = accountId(accounts, "6000");
        String cashId = accountId(accounts, "1000");

        MvcResult centreResult = mockMvc.perform(post("/v1/companies/{companyId}/cost-centres", workspace.companyId())
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"code":"OPS","name":"Operations"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        String centreId = objectMapper.readTree(centreResult.getResponse().getContentAsString()).get("id").asText();

        MvcResult projectResult = mockMvc.perform(post("/v1/companies/{companyId}/projects", workspace.companyId())
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"code":"BUILD-1","name":"Office buildout","costCentreId":"%s",
                                 "startsOn":"2026-01-01","endsOn":"2026-12-31"}
                                """.formatted(centreId)))
                .andExpect(status().isCreated())
                .andReturn();
        String projectId = objectMapper.readTree(projectResult.getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reference":"PROJECT-EXPENSE","entryDate":"2026-03-15",
                                 "description":"Project supplies","lines":[
                                   {"accountId":"%s","description":"Allocated supplies","debit":50,"credit":0,
                                    "projectId":"%s"},
                                   {"accountId":"%s","description":"Cash","debit":0,"credit":50}
                                 ]}
                                """.formatted(expenseId, projectId, cashId)))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/v1/companies/{companyId}/reports/project-accounting", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].costCentreCode").value("OPS"))
                .andExpect(jsonPath("$[0].projectCode").value("BUILD-1"))
                .andExpect(jsonPath("$[0].accountType").value("EXPENSE"))
                .andExpect(jsonPath("$[0].amount").value(50));
    }

    @Test
    void projectAccountingRequiresMembership() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/projects", workspace.companyId()))
                .andExpect(status().isUnauthorized());
    }

    private TestWorkspace createWorkspace() throws Exception {
        String email = "project-" + UUID.randomUUID() + "@example.test";
        MvcResult auth = mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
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
                                {"companyName":"Project %s","branchName":"Main office",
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
