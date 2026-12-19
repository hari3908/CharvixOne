package com.charvix.service.inventory;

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
class InventoryControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void purchaseAndSalesDocumentsUpdateWeightedAverageStockAndPostCogs() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String revenueId = accountId(accounts, "4000");
        String inventoryId = accountId(accounts, "1200");
        String cogsId = accountId(accounts, "5000");

        JsonNode warehouse = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/warehouses", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"code":"MAIN","name":"Main warehouse"}
                                        """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());

        JsonNode item = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/inventory/items", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "sku":"WIDGET-1",
                                          "name":"Widget",
                                          "unitOfMeasure":"each",
                                          "revenueAccountId":"%s",
                                          "inventoryAccountId":"%s",
                                          "cogsAccountId":"%s"
                                        }
                                        """.formatted(revenueId, inventoryId, cogsId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());

        String supplierId = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/suppliers", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"name":"Inventory supplier"}
                                        """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();

        createPurchaseBill(workspace, supplierId, item, warehouse, inventoryId, 10, 10);
        createPurchaseBill(workspace, supplierId, item, warehouse, inventoryId, 10, 20);

        mockMvc.perform(get("/v1/companies/{companyId}/inventory/stock", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].quantityOnHand").value(20.0))
                .andExpect(jsonPath("$[0].averageUnitCost").value(15.0))
                .andExpect(jsonPath("$[0].inventoryValue").value(300.0));

        String customerId = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/customers", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"name":"Inventory customer"}
                                        """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();

        JsonNode invoice = objectMapper.readTree(mockMvc.perform(post("/v1/companies/{companyId}/invoices", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "customerId":"%s",
                                  "issueDate":"2026-03-15",
                                  "dueDate":"2026-03-31",
                                  "lines":[
                                    {
                                      "revenueAccountId":"%s",
                                      "description":"Widget",
                                      "quantity":5,
                                      "unitPrice":35,
                                      "inventoryItemId":"%s",
                                      "warehouseId":"%s"
                                    }
                                  ]
                                }
                                """.formatted(customerId, revenueId, item.get("id").asText(), warehouse.get("id").asText())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(175.0))
                .andReturn().getResponse().getContentAsString());

        mockMvc.perform(get("/v1/companies/{companyId}/inventory/stock", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].quantityOnHand").value(15.0))
                .andExpect(jsonPath("$[0].averageUnitCost").value(15.0))
                .andExpect(jsonPath("$[0].inventoryValue").value(225.0));

        mockMvc.perform(get("/v1/companies/{companyId}/inventory/movements", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].movementType").value("SALE"))
                .andExpect(jsonPath("$[0].totalCost").value(75.0));

        JsonNode trialBalance = objectMapper.readTree(mockMvc.perform(
                        get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(225.0, rowBalance(trialBalance, "1200"));
        assertEquals(75.0, rowBalance(trialBalance, "5000"));
        assertEquals(-175.0, rowBalance(trialBalance, "4000"));

        mockMvc.perform(post("/v1/companies/{companyId}/invoices/{invoiceId}/credit-notes",
                                workspace.companyId(), invoice.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "issuedOn":"2026-03-16",
                                  "reason":"Customer returned two widgets",
                                  "revenueAccountId":"%s",
                                  "amount":10,
                                  "inventoryReturnLines":[
                                    {"inventoryItemId":"%s","warehouseId":"%s","quantity":2}
                                  ]
                                }
                                """.formatted(revenueId, item.get("id").asText(), warehouse.get("id").asText())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amount").value(10.0));

        mockMvc.perform(get("/v1/companies/{companyId}/inventory/stock", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].quantityOnHand").value(17.0));

        mockMvc.perform(post("/v1/companies/{companyId}/invoices/{invoiceId}/credit-notes",
                                workspace.companyId(), invoice.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "issuedOn":"2026-03-17",
                                  "reason":"Return quantity exceeds the invoice",
                                  "revenueAccountId":"%s",
                                  "amount":1,
                                  "inventoryReturnLines":[
                                    {"inventoryItemId":"%s","warehouseId":"%s","quantity":4}
                                  ]
                                }
                                """.formatted(revenueId, item.get("id").asText(), warehouse.get("id").asText())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Return quantity exceeds the unreturned quantity on the source document."));

        mockMvc.perform(get("/v1/companies/{companyId}/reports/trial-balance", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code == '1200')].balance").value(255.0))
                .andExpect(jsonPath("$[?(@.code == '5000')].balance").value(45.0));
    }

    @Test
    void salesInvoiceCannotIssueMoreStockThanIsAvailable() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String revenueId = accountId(accounts, "4000");
        String inventoryId = accountId(accounts, "1200");
        String cogsId = accountId(accounts, "5000");
        JsonNode warehouse = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/warehouses", workspace.companyId())
                                .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                                .content("{\"code\":\"MAIN\",\"name\":\"Main warehouse\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        JsonNode item = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/inventory/items", workspace.companyId())
                                .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"sku":"WIDGET-2","name":"Widget","unitOfMeasure":"each",
                                         "revenueAccountId":"%s","inventoryAccountId":"%s","cogsAccountId":"%s"}
                                        """.formatted(revenueId, inventoryId, cogsId)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        JsonNode supplier = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/suppliers", workspace.companyId())
                                .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                                .content("{\"name\":\"Supplier\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        createPurchaseBill(workspace, supplier.get("id").asText(), item, warehouse, inventoryId, 2, 10);
        String customerId = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/customers", workspace.companyId())
                                .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                                .content("{\"name\":\"Customer\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/v1/companies/{companyId}/invoices", workspace.companyId())
                        .cookie(workspace.cookie()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"customerId":"%s","issueDate":"2026-03-15","dueDate":"2026-03-31",
                                 "lines":[{"revenueAccountId":"%s","description":"Widget","quantity":3,
                                 "unitPrice":20,"inventoryItemId":"%s","warehouseId":"%s"}]}
                                """.formatted(customerId, revenueId, item.get("id").asText(), warehouse.get("id").asText())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Not enough stock is available for Widget."));

        mockMvc.perform(get("/v1/companies/{companyId}/inventory/stock", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].quantityOnHand").value(2.0));
        mockMvc.perform(get("/v1/companies/{companyId}/invoices", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void transferAndStockCountAdjustmentsUpdateQuantitiesAndPostJournalEntries() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        String inventoryAccountId = accountId(accounts, "1200");
        String expenseAccountId = accountId(accounts, "5000");
        JsonNode sourceWarehouse = createWarehouse(workspace, "MAIN", "Main warehouse");
        JsonNode targetWarehouse = createWarehouse(workspace, "REMOTE", "Remote warehouse");
        JsonNode item = createItem(workspace, accounts, "TRANSFER-1");
        JsonNode supplier = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/suppliers", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"name\":\"Transfer supplier\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
        createPurchaseBill(workspace, supplier.get("id").asText(), item, sourceWarehouse,
                inventoryAccountId, 10, 10);

        mockMvc.perform(post("/v1/companies/{companyId}/inventory/transfers", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "inventoryItemId":"%s",
                                  "sourceWarehouseId":"%s",
                                  "targetWarehouseId":"%s",
                                  "quantity":4,
                                  "transferDate":"2026-03-16",
                                  "notes":"Replenish remote location"
                                }
                                """.formatted(item.get("id").asText(), sourceWarehouse.get("id").asText(),
                                targetWarehouse.get("id").asText())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantity").value(4.0));

        mockMvc.perform(post("/v1/companies/{companyId}/inventory/adjustments", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "inventoryItemId":"%s",
                                  "warehouseId":"%s",
                                  "countedQuantity":5,
                                  "offsetAccountId":"%s",
                                  "adjustmentDate":"2026-03-17",
                                  "reason":"Damaged stock found during count"
                                }
                                """.formatted(item.get("id").asText(), sourceWarehouse.get("id").asText(),
                                expenseAccountId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.systemQuantity").value(6.0))
                .andExpect(jsonPath("$.quantityChange").value(-1.0))
                .andExpect(jsonPath("$.totalCost").value(10.0));

        mockMvc.perform(get("/v1/companies/{companyId}/inventory/stock", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.warehouseId == '%s')].quantityOnHand"
                        .formatted(sourceWarehouse.get("id").asText())).value(5.0))
                .andExpect(jsonPath("$[?(@.warehouseId == '%s')].quantityOnHand"
                        .formatted(targetWarehouse.get("id").asText())).value(4.0));
        mockMvc.perform(get("/v1/companies/{companyId}/inventory/transfers", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        mockMvc.perform(get("/v1/companies/{companyId}/inventory/adjustments", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void supplierReturnRestocksAndPreventsReturningMoreThanReceived() throws Exception {
        TestWorkspace workspace = createWorkspace();
        JsonNode accounts = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/accounts/initialize", workspace.companyId())
                                .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        JsonNode warehouse = createWarehouse(workspace, "MAIN", "Main warehouse");
        JsonNode item = createItem(workspace, accounts, "RETURN-1");
        JsonNode supplier = objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/suppliers", workspace.companyId())
                                .cookie(workspace.cookie())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"name\":\"Return supplier\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
        JsonNode bill = createPurchaseBill(workspace, supplier.get("id").asText(), item, warehouse,
                accountId(accounts, "1200"), 10, 10);

        mockMvc.perform(post("/v1/companies/{companyId}/purchase-bills/{billId}/returns",
                                workspace.companyId(), bill.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "returnedOn":"2026-03-16",
                                  "reason":"Damaged delivery",
                                  "amount":30,
                                  "inventoryReturnLines":[
                                    {"inventoryItemId":"%s","warehouseId":"%s","quantity":3}
                                  ]
                                }
                                """.formatted(item.get("id").asText(), warehouse.get("id").asText())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amount").value(30.0));

        mockMvc.perform(get("/v1/companies/{companyId}/inventory/stock", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].quantityOnHand").value(7.0));

        mockMvc.perform(post("/v1/companies/{companyId}/purchase-bills/{billId}/returns",
                                workspace.companyId(), bill.get("id").asText())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "returnedOn":"2026-03-17",
                                  "reason":"Exceeds delivered quantity",
                                  "amount":20,
                                  "inventoryReturnLines":[
                                    {"inventoryItemId":"%s","warehouseId":"%s","quantity":8}
                                  ]
                                }
                                """.formatted(item.get("id").asText(), warehouse.get("id").asText())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value(
                        "Return quantity exceeds the unreturned quantity on the source document."));

        mockMvc.perform(get("/v1/companies/{companyId}/purchase-returns", workspace.companyId())
                        .cookie(workspace.cookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void inventoryEndpointsRequireCompanyMembership() throws Exception {
        TestWorkspace workspace = createWorkspace();
        mockMvc.perform(get("/v1/companies/{companyId}/inventory/items", workspace.companyId()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/v1/companies/{companyId}/inventory/items", UUID.randomUUID())
                        .cookie(workspace.cookie()))
                .andExpect(status().isForbidden());
    }

    private JsonNode createPurchaseBill(
            TestWorkspace workspace, String supplierId, JsonNode item, JsonNode warehouse,
            String inventoryAccountId, int quantity, int unitPrice
    ) throws Exception {
        return objectMapper.readTree(mockMvc.perform(post("/v1/companies/{companyId}/purchase-bills", workspace.companyId())
                        .cookie(workspace.cookie())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "supplierId":"%s","issueDate":"2026-03-10","dueDate":"2026-03-31",
                                  "lines":[{"expenseAccountId":"%s","description":"Widget","quantity":%s,
                                  "unitPrice":%s,"inventoryItemId":"%s","warehouseId":"%s"}]
                                }
                                """.formatted(supplierId, inventoryAccountId, quantity, unitPrice,
                                item.get("id").asText(), warehouse.get("id").asText())))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
    }

    private JsonNode createWarehouse(TestWorkspace workspace, String code, String name) throws Exception {
        return objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/warehouses", workspace.companyId())
                                  .cookie(workspace.cookie())
                                  .contentType(MediaType.APPLICATION_JSON)
                                  .content("{\"code\":\"%s\",\"name\":\"%s\"}".formatted(code, name)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
    }

    private JsonNode createItem(TestWorkspace workspace, JsonNode accounts, String sku) throws Exception {
        return objectMapper.readTree(mockMvc.perform(
                        post("/v1/companies/{companyId}/inventory/items", workspace.companyId())
                                  .cookie(workspace.cookie())
                                  .contentType(MediaType.APPLICATION_JSON)
                                  .content("""
                                          {
                                            "sku":"%s",
                                            "name":"Test item",
                                            "unitOfMeasure":"each",
                                            "revenueAccountId":"%s",
                                            "inventoryAccountId":"%s",
                                            "cogsAccountId":"%s"
                                          }
                                          """.formatted(sku, accountId(accounts, "4000"),
                                          accountId(accounts, "1200"), accountId(accounts, "5000"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
    }

    private TestWorkspace createWorkspace() throws Exception {
        Cookie cookie = registerAndGetSessionCookie();
        MvcResult result = mockMvc.perform(post("/v1/companies")
                        .cookie(cookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"companyName":"Inventory %s","branchName":"Main office",
                                 "currencyCode":"USD","financialYearStart":"2026-01-01"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated())
                .andReturn();
        String companyId = objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asText();
        return new TestWorkspace(cookie, companyId);
    }

    private Cookie registerAndGetSessionCookie() throws Exception {
        String email = "inventory-" + UUID.randomUUID() + "@example.test";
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
