package com.charvix.service.assets;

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
class FixedAssetsControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void acquisitionAndMonthlyStraightLineDepreciationPostBalancedJournalsIdempotently() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String assetAccountId = accountId(accounts, "1500");
        String fundingAccountId = accountId(accounts, "1010");
        String accumulatedAccountId = accountId(accounts, "1590");
        String depreciationExpenseId = accountId(accounts, "6310");

        mockMvc.perform(post("/v1/companies/{companyId}/fixed-assets", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "assetNumber":"LAPTOP-01",
                                  "name":"Office laptop",
                                  "acquiredOn":"2026-02-15",
                                  "cost":1200,
                                  "residualValue":0,
                                  "usefulLifeMonths":12,
                                  "assetAccountId":"%s",
                                  "accumulatedDepreciationAccountId":"%s",
                                  "depreciationExpenseAccountId":"%s",
                                  "fundingAccountId":"%s"
                                }
                                """.formatted(assetAccountId, accumulatedAccountId, depreciationExpenseId, fundingAccountId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.assetNumber").value("LAPTOP-01"))
                .andExpect(jsonPath("$.bookValue").value(1200));

        String runBody = """
                {"throughDate":"2026-03-01"}
                """;
        mockMvc.perform(post("/v1/companies/{companyId}/fixed-assets/depreciation/run", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(runBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entriesCreated").value(1))
                .andExpect(jsonPath("$.totalAmount").value(100))
                .andExpect(jsonPath("$.entries[0].journalReference").value(
                        org.hamcrest.Matchers.startsWith("FA-DEP-")));

        mockMvc.perform(post("/v1/companies/{companyId}/fixed-assets/depreciation/run", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(runBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entriesCreated").value(0))
                .andExpect(jsonPath("$.totalAmount").value(0));

        JsonNode assets = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/fixed-assets", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andReturn().getResponse().getContentAsString());
        assertEquals(100.0, assets.get(0).get("accumulatedDepreciation").asDouble());
        assertEquals(1100.0, assets.get(0).get("bookValue").asDouble());
        mockMvc.perform(post("/v1/companies/{companyId}/fixed-assets/{assetId}/dispose",
                        workspace.companyId(), assets.get(0).get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"disposedOn":"2026-03-31","proceeds":900,
                                 "proceedsAccountId":"%s","gainAccountId":"%s","lossAccountId":"%s"}
                                """.formatted(fundingAccountId, accountId(accounts, "4000"), accountId(accounts, "6300"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.disposed").value(true))
                .andExpect(jsonPath("$.disposalProceeds").value(900))
                .andExpect(jsonPath("$.bookValue").value(1100));
        mockMvc.perform(post("/v1/companies/{companyId}/fixed-assets/{assetId}/dispose",
                        workspace.companyId(), assets.get(0).get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"disposedOn":"2026-03-31","proceeds":900,
                                 "proceedsAccountId":"%s","gainAccountId":"%s","lossAccountId":"%s"}
                                """.formatted(fundingAccountId, accountId(accounts, "4000"), accountId(accounts, "6300"))))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/v1/companies/{companyId}/fixed-assets/depreciation/run", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"throughDate\":\"2026-04-01\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entriesCreated").value(0));
        mockMvc.perform(get("/v1/companies/{companyId}/journals", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));
    }

    @Test
    void fixedAssetEndpointsRequireCompanyMembership() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/fixed-assets", workspace.companyId()))
                .andExpect(status().isUnauthorized());
    }

    private TestWorkspace createWorkspace() throws Exception {
        String email = "asset-" + UUID.randomUUID() + "@example.test";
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
                                  "companyName":"Fixed assets %s",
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
