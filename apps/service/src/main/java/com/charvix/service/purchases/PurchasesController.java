package com.charvix.service.purchases;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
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

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/companies/{companyId}")
public class PurchasesController {
    private final PurchasesService purchasesService;

    public PurchasesController(PurchasesService purchasesService) {
        this.purchasesService = purchasesService;
    }

    @GetMapping("/suppliers")
    public List<PurchasesService.SupplierSummary> suppliers(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return purchasesService.suppliers(sessionToken, companyId);
    }

    @PostMapping("/suppliers")
    public ResponseEntity<PurchasesService.SupplierSummary> createSupplier(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateSupplierBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(purchasesService.createSupplier(
                sessionToken, companyId,
                new PurchasesService.CreateSupplierRequest(body.name(), body.email(), body.phone(), body.billingAddress())
        ));
    }

    @GetMapping("/purchase-orders")
    public List<PurchasesService.PurchaseOrderSummary> purchaseOrders(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return purchasesService.purchaseOrders(sessionToken, companyId);
    }

    @PostMapping("/purchase-orders")
    public ResponseEntity<PurchasesService.PurchaseOrderSummary> createPurchaseOrder(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreatePurchaseOrderBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(purchasesService.createPurchaseOrder(
                sessionToken, companyId,
                new PurchasesService.CreatePurchaseOrderRequest(
                        body.supplierId(), body.orderedOn(), body.expectedOn(), body.notes(),
                        body.lines().stream()
                                .map(line -> new PurchasesService.CreatePurchaseBillLine(
                                        line.expenseAccountId(), line.description(), line.quantity(), line.unitPrice(),
                                        null
                                )).toList()
                )
        ));
    }

    @GetMapping("/purchase-bills")
    public List<PurchasesService.PurchaseBillSummary> bills(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return purchasesService.bills(sessionToken, companyId);
    }

    @PostMapping("/purchase-bills")
    public ResponseEntity<PurchasesService.PurchaseBillSummary> createBill(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreatePurchaseBillBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(purchasesService.createBill(
                sessionToken, companyId,
                new PurchasesService.CreatePurchaseBillRequest(
                        body.supplierId(), body.issueDate(), body.dueDate(), body.supplierReference(),
                        body.notes(), body.lines().stream()
                                .map(line -> new PurchasesService.CreatePurchaseBillLine(
                                        line.expenseAccountId(), line.description(), line.quantity(), line.unitPrice(),
                                        line.taxCodeId(), line.inventoryItemId(), line.warehouseId()
                                )).toList(), body.purchaseOrderId()
                )
        ));
    }

    @PostMapping("/purchase-bills/{billId}/returns")
    public ResponseEntity<PurchasesService.PurchaseReturnSummary> createReturn(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String billId,
            @Valid @RequestBody CreatePurchaseReturnBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(purchasesService.createReturn(
                sessionToken, companyId, billId,
                new PurchasesService.CreatePurchaseReturnRequest(
                        body.returnedOn(), body.reason(), body.amount(),
                        body.inventoryReturnLines() == null ? List.of() : body.inventoryReturnLines().stream()
                                .map(line -> new com.charvix.service.inventory.InventoryService.ReturnLineRequest(
                                        line.inventoryItemId(), line.warehouseId(), line.quantity()))
                                .toList()
                )
        ));
    }

    @GetMapping("/purchase-returns")
    public List<PurchasesService.PurchaseReturnSummary> purchaseReturns(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return purchasesService.purchaseReturns(sessionToken, companyId);
    }

    @PostMapping("/purchase-bills/{billId}/payments")
    public ResponseEntity<PurchasesService.PurchasePaymentSummary> recordPayment(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String billId,
            @Valid @RequestBody CreatePurchasePaymentBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(purchasesService.recordPayment(
                sessionToken, companyId, billId,
                new PurchasesService.CreatePurchasePaymentRequest(body.cashAccountId(), body.paidOn(), body.amount())
        ));
    }

    @GetMapping("/reports/payables")
    public List<PurchasesService.PayableRow> payables(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return purchasesService.payables(sessionToken, companyId);
    }

    public record CreateSupplierBody(
            @NotBlank @Size(max = 160) String name,
            @Email @Size(max = 254) String email,
            @Size(max = 40) String phone,
            @Size(max = 500) String billingAddress
    ) {}

    public record CreatePurchaseBillBody(
            @NotBlank @Size(max = 36) String supplierId,
            @NotNull LocalDate issueDate,
            @NotNull LocalDate dueDate,
            @Size(max = 80) String supplierReference,
            @Size(max = 500) String notes,
            @NotEmpty @Size(max = 100) List<@NotNull @Valid CreatePurchaseBillLineBody> lines,
            @Size(max = 36) String purchaseOrderId
    ) {}

    public record CreatePurchaseOrderBody(
            @NotBlank @Size(max = 36) String supplierId,
            @NotNull LocalDate orderedOn,
            @NotNull LocalDate expectedOn,
            @Size(max = 500) String notes,
            @NotEmpty @Size(max = 100) List<@NotNull @Valid CreatePurchaseBillLineBody> lines
    ) {}

    public record CreatePurchaseReturnBody(
            @NotNull LocalDate returnedOn,
            @NotBlank @Size(max = 240) String reason,
            @NotNull @DecimalMin(value = "0.01", inclusive = true) @Digits(integer = 17, fraction = 2) BigDecimal amount,
            @Size(max = 100) List<@NotNull @Valid InventoryReturnLineBody> inventoryReturnLines
    ) {}

    public record InventoryReturnLineBody(
            @NotBlank @Size(max = 36) String inventoryItemId,
            @NotBlank @Size(max = 36) String warehouseId,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 4) BigDecimal quantity
    ) {}

    public record CreatePurchaseBillLineBody(
            @NotBlank @Size(max = 36) String expenseAccountId,
            @NotBlank @Size(max = 240) String description,
            @NotNull @DecimalMin(value = "0.0000", inclusive = false) @Digits(integer = 11, fraction = 4) BigDecimal quantity,
            @NotNull @DecimalMin(value = "0.0000", inclusive = false) @Digits(integer = 11, fraction = 4) BigDecimal unitPrice,
            @Size(max = 36) String taxCodeId,
            @Size(max = 36) String inventoryItemId,
            @Size(max = 36) String warehouseId
    ) {}

    public record CreatePurchasePaymentBody(
            @NotBlank @Size(max = 36) String cashAccountId,
            @NotNull LocalDate paidOn,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 2) BigDecimal amount
    ) {}
}

@RestControllerAdvice(assignableTypes = PurchasesController.class)
class PurchasesExceptionHandler {
    @ExceptionHandler(PurchasesService.PurchasesUnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(PurchasesService.PurchasesAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(PurchasesService.PurchasesConflictException.class)
    ResponseEntity<Map<String, String>> conflict(PurchasesService.PurchasesConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(PurchasesService.PurchasesNotFoundException.class)
    ResponseEntity<Map<String, String>> notFound(PurchasesService.PurchasesNotFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
