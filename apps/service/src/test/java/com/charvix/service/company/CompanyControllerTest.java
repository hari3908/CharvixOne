package com.charvix.service.company;

import jakarta.servlet.http.Cookie;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class CompanyControllerTest {
    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void companyCreationCreatesOwnerBranchFinancialYearAndAuditEvent() throws Exception {
        Cookie sessionCookie = registerAndGetSessionCookie();

        mockMvc.perform(post("/v1/companies")
                        .cookie(sessionCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Northwind Studio",
                                  "branchName": "Head office",
                                  "currencyCode": "INR",
                                  "financialYearStart": "2026-04-01"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Northwind Studio"))
                .andExpect(jsonPath("$.currencyCode").value("INR"))
                .andExpect(jsonPath("$.branchName").value("Head office"))
                .andExpect(jsonPath("$.financialYearName").value("FY 2026-2027"))
                .andExpect(jsonPath("$.financialYearStart").value("2026-04-01"))
                .andExpect(jsonPath("$.financialYearEnd").value("2027-03-31"))
                .andExpect(jsonPath("$.role").value("OWNER"));

        mockMvc.perform(get("/v1/companies").cookie(sessionCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Northwind Studio"))
                .andExpect(jsonPath("$[0].role").value("OWNER"));
    }

    @Test
    void companyDataRequiresAnAuthenticatedSession() throws Exception {
        mockMvc.perform(get("/v1/companies"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Authentication required"));

        mockMvc.perform(post("/v1/companies")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Unauthorized",
                                  "branchName": "Main",
                                  "currencyCode": "USD",
                                  "financialYearStart": "2026-01-01"
                                }
                                """))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void companyCreationRejectsInvalidCurrencyAndMissingFinancialYearStart() throws Exception {
        Cookie sessionCookie = registerAndGetSessionCookie();

        mockMvc.perform(post("/v1/companies")
                        .cookie(sessionCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Invalid company",
                                  "branchName": "Main",
                                  "currencyCode": "US dollars",
                                  "financialYearStart": "2026-01-01"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid request"));

        mockMvc.perform(post("/v1/companies")
                        .cookie(sessionCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Missing year",
                                  "branchName": "Main",
                                  "currencyCode": "USD"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid request"));
    }

    @Test
    void ownerCanUpdateCompanyProfileAndReportingCurrency() throws Exception {
        Cookie sessionCookie = registerAndGetSessionCookie();
        MvcResult created = mockMvc.perform(post("/v1/companies")
                        .cookie(sessionCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Initial name",
                                  "branchName": "Main office",
                                  "currencyCode": "USD",
                                  "financialYearStart": "2026-04-01"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        String companyId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(put("/v1/companies/{companyId}/settings", companyId)
                        .cookie(sessionCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Updated company",
                                  "branchName": "Central office",
                                  "currencyCode": "INR"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Updated company"))
                .andExpect(jsonPath("$.branchName").value("Central office"))
                .andExpect(jsonPath("$.currencyCode").value("INR"))
                .andExpect(jsonPath("$.financialYearName").value("FY 2026-2027"));
    }

    @Test
    void companySettingsCannotBeChangedByAnotherUserOrWithInvalidCurrency() throws Exception {
        Cookie ownerSession = registerAndGetSessionCookie();
        MvcResult created = mockMvc.perform(post("/v1/companies")
                        .cookie(ownerSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Private company",
                                  "branchName": "Main",
                                  "currencyCode": "USD",
                                  "financialYearStart": "2026-01-01"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        String companyId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText();
        Cookie otherUserSession = registerAndGetSessionCookie();

        mockMvc.perform(put("/v1/companies/{companyId}/settings", companyId)
                        .cookie(otherUserSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Hijacked",
                                  "branchName": "Elsewhere",
                                  "currencyCode": "USD"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Company owner access required"));

        mockMvc.perform(put("/v1/companies/{companyId}/settings", companyId)
                        .cookie(ownerSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Invalid currency",
                                  "branchName": "Main",
                                  "currencyCode": "US dollars"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid request"));
    }

    @Test
    void reportingCurrencyCannotChangeAfterJournalsArePosted() throws Exception {
        Cookie sessionCookie = registerAndGetSessionCookie();
        MvcResult created = mockMvc.perform(post("/v1/companies")
                        .cookie(sessionCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Established company",
                                  "branchName": "Main",
                                  "currencyCode": "USD",
                                  "financialYearStart": "2026-01-01"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        String companyId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText();
        String financialYearId = jdbc.queryForObject("""
                SELECT id FROM charvix_one.financial_years WHERE company_id = ?
                """, String.class, companyId);
        String userId = jdbc.queryForObject("""
                SELECT user_id FROM charvix_one.company_memberships WHERE company_id = ?
                """, String.class, companyId);
        jdbc.update("""
                INSERT INTO charvix_one.journal_entries
                    (id, company_id, financial_year_id, reference, entry_date, description, created_by)
                VALUES (?, ?, ?, 'SETTINGS-TEST', '2026-01-02', 'Existing journal', ?)
                """, UUID.randomUUID().toString(), companyId, financialYearId, userId);

        mockMvc.perform(put("/v1/companies/{companyId}/settings", companyId)
                        .cookie(sessionCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Established company",
                                  "branchName": "Main",
                                  "currencyCode": "INR"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Reporting currency cannot be changed after journal entries have been posted."));
    }

    @Test
    void companyMembershipsAreIsolatedBetweenUsers() throws Exception {
        Cookie ownerSession = registerAndGetSessionCookie();
        mockMvc.perform(post("/v1/companies")
                        .cookie(ownerSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "companyName": "Private company",
                                  "branchName": "Head office",
                                  "currencyCode": "USD",
                                  "financialYearStart": "2026-01-01"
                                }
                                """))
                .andExpect(status().isCreated());

        Cookie otherUserSession = registerAndGetSessionCookie();
        mockMvc.perform(get("/v1/companies").cookie(otherUserSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
    }

    private Cookie registerAndGetSessionCookie() throws Exception {
        String email = "company-" + UUID.randomUUID() + "@example.test";
        MvcResult result = mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"correct-horse-battery"}
                                """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn();

        String setCookie = result.getResponse().getHeader("Set-Cookie");
        String token = setCookie.substring("CHARVIX_SESSION=".length(), setCookie.indexOf(';'));
        return new Cookie("CHARVIX_SESSION", token);
    }
}
