package com.charvix.service.inventory;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.math.BigDecimal;
import java.time.LocalDate;

@RestController
@RequestMapping("/v1/companies/{companyId}")
public class InventoryController {
    private final InventoryService inventoryService;

    public InventoryController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @GetMapping("/inventory/items")
    public List<InventoryService.InventoryItemSummary> items(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return inventoryService.items(sessionToken, companyId);
    }

    @PostMapping("/inventory/items")
    public ResponseEntity<InventoryService.InventoryItemSummary> createItem(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateInventoryItemBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(inventoryService.createItem(
                sessionToken, companyId,
                new InventoryService.CreateInventoryItemRequest(
                        body.sku(), body.name(), body.unitOfMeasure(), body.revenueAccountId(),
                        body.inventoryAccountId(), body.cogsAccountId()
                )
        ));
    }

    @GetMapping("/warehouses")
    public List<InventoryService.WarehouseSummary> warehouses(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return inventoryService.warehouses(sessionToken, companyId);
    }

    @PostMapping("/warehouses")
    public ResponseEntity<InventoryService.WarehouseSummary> createWarehouse(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateWarehouseBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(inventoryService.createWarehouse(
                sessionToken, companyId, new InventoryService.CreateWarehouseRequest(body.code(), body.name())
        ));
    }

    @GetMapping("/inventory/stock")
    public List<InventoryService.StockSummary> stock(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return inventoryService.stock(sessionToken, companyId);
    }

    @GetMapping("/inventory/movements")
    public List<InventoryService.MovementSummary> movements(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return inventoryService.movements(sessionToken, companyId);
    }

    @GetMapping("/inventory/transfers")
    public List<InventoryService.TransferSummary> transfers(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return inventoryService.transfers(sessionToken, companyId);
    }

    @PostMapping("/inventory/transfers")
    public ResponseEntity<InventoryService.TransferSummary> transfer(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateTransferBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(inventoryService.transfer(
                sessionToken, companyId,
                new InventoryService.CreateTransferRequest(
                        body.inventoryItemId(), body.sourceWarehouseId(), body.targetWarehouseId(),
                        body.quantity(), body.transferDate(), body.notes()
                )
        ));
    }

    @GetMapping("/inventory/adjustments")
    public List<InventoryService.AdjustmentSummary> adjustments(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return inventoryService.adjustments(sessionToken, companyId);
    }

    @PostMapping("/inventory/adjustments")
    public ResponseEntity<InventoryService.AdjustmentSummary> adjust(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateAdjustmentBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(inventoryService.adjust(
                sessionToken, companyId,
                new InventoryService.CreateAdjustmentRequest(
                        body.inventoryItemId(), body.warehouseId(), body.countedQuantity(),
                        body.unitCost(), body.offsetAccountId(), body.adjustmentDate(), body.reason()
                )
        ));
    }

    public record CreateInventoryItemBody(
            @NotBlank @Size(max = 64) String sku,
            @NotBlank @Size(max = 160) String name,
            @NotBlank @Size(max = 24) String unitOfMeasure,
            @NotBlank @Size(max = 36) String revenueAccountId,
            @NotBlank @Size(max = 36) String inventoryAccountId,
            @NotBlank @Size(max = 36) String cogsAccountId
    ) {}

    public record CreateWarehouseBody(
            @NotBlank @Size(max = 32) String code,
            @NotBlank @Size(max = 120) String name
    ) {}

    public record CreateTransferBody(
            @NotBlank @Size(max = 36) String inventoryItemId,
            @NotBlank @Size(max = 36) String sourceWarehouseId,
            @NotBlank @Size(max = 36) String targetWarehouseId,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 11, fraction = 4) BigDecimal quantity,
            @NotNull LocalDate transferDate,
            @Size(max = 240) String notes
    ) {}

    public record CreateAdjustmentBody(
            @NotBlank @Size(max = 36) String inventoryItemId,
            @NotBlank @Size(max = 36) String warehouseId,
            @NotNull @DecimalMin(value = "0.0000") @Digits(integer = 11, fraction = 4) BigDecimal countedQuantity,
            @DecimalMin(value = "0.0001") @Digits(integer = 13, fraction = 6) BigDecimal unitCost,
            @NotBlank @Size(max = 36) String offsetAccountId,
            @NotNull LocalDate adjustmentDate,
            @NotBlank @Size(max = 240) String reason
    ) {}

    public record InventoryReturnLineBody(
            @NotBlank @Size(max = 36) String inventoryItemId,
            @NotBlank @Size(max = 36) String warehouseId,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 11, fraction = 4) BigDecimal quantity
    ) {}
}

@RestControllerAdvice(assignableTypes = InventoryController.class)
class InventoryExceptionHandler {
    @ExceptionHandler(InventoryService.InventoryUnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(InventoryService.InventoryAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(InventoryService.InventoryConflictException.class)
    ResponseEntity<Map<String, String>> conflict(InventoryService.InventoryConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> statusError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode())
                .body(Map.of("error", exception.getReason() == null ? "Request failed" : exception.getReason()));
    }
}
