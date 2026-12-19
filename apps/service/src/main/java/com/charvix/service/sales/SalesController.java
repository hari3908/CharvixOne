package com.charvix.service.sales;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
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
public class SalesController {
    private final SalesService salesService;

    public SalesController(SalesService salesService) {
        this.salesService = salesService;
    }

    @GetMapping("/customers")
    public List<SalesService.CustomerSummary> customers(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return salesService.customers(sessionToken, companyId);
    }

    @PostMapping("/customers")
    public ResponseEntity<SalesService.CustomerSummary> createCustomer(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateCustomerBody body
    ) {
        var result = salesService.createCustomer(
                sessionToken, companyId,
                new SalesService.CreateCustomerRequest(body.name(), body.email(), body.phone(), body.billingAddress())
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @GetMapping("/invoices")
    public List<SalesService.InvoiceSummary> invoices(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return salesService.invoices(sessionToken, companyId);
    }

    @PostMapping("/invoices")
    public ResponseEntity<SalesService.InvoiceSummary> createInvoice(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateInvoiceBody body
    ) {
        var result = salesService.createInvoice(
                sessionToken, companyId,
                new SalesService.CreateInvoiceRequest(
                        body.customerId(), body.issueDate(), body.dueDate(), body.notes(),
                        body.lines().stream()
                                .map(line -> new SalesService.CreateInvoiceLine(
                                        line.revenueAccountId(), line.description(), line.quantity(), line.unitPrice(),
                                        line.taxCodeId(), null, null, line.inventoryItemId(), line.warehouseId()
                                ))
                                .toList(),
                        null
                )
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @PostMapping("/invoices/{invoiceId}/receipts")
    public ResponseEntity<SalesService.ReceiptSummary> recordReceipt(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String invoiceId,
            @Valid @RequestBody CreateReceiptBody body
    ) {
        var result = salesService.recordReceipt(
                sessionToken, companyId, invoiceId,
                new SalesService.CreateReceiptRequest(body.cashAccountId(), body.receivedOn(), body.amount())
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @GetMapping("/quotes")
    public List<SalesService.QuoteSummary> quotes(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return salesService.quotes(sessionToken, companyId);
    }

    @PostMapping("/quotes")
    public ResponseEntity<SalesService.QuoteSummary> createQuote(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateQuoteBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesService.createQuote(
                sessionToken, companyId,
                new SalesService.CreateQuoteRequest(
                        body.customerId(), body.issuedOn(), body.expiresOn(), body.notes(), invoiceLines(body.lines())
                )
        ));
    }

    @PostMapping("/quotes/{quoteId}/status")
    public SalesService.QuoteSummary updateQuoteStatus(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String quoteId,
            @Valid @RequestBody QuoteStatusBody body
    ) {
        return salesService.updateQuoteStatus(sessionToken, companyId, quoteId, body.status());
    }

    @PostMapping("/quotes/{quoteId}/convert")
    public ResponseEntity<SalesService.InvoiceSummary> convertQuote(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String quoteId,
            @Valid @RequestBody ConvertQuoteBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesService.convertQuote(
                sessionToken, companyId, quoteId,
                new SalesService.ConvertQuoteRequest(body.issueDate(), body.dueDate())
        ));
    }

    @GetMapping("/recurring-invoices")
    public List<SalesService.RecurringInvoiceSummary> recurringInvoices(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return salesService.recurringInvoices(sessionToken, companyId);
    }

    @PostMapping("/recurring-invoices")
    public ResponseEntity<SalesService.RecurringInvoiceSummary> createRecurringInvoice(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateRecurringInvoiceBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesService.createRecurringInvoice(
                sessionToken, companyId,
                new SalesService.CreateRecurringInvoiceRequest(
                        body.customerId(), body.name(), body.nextIssueOn(), body.intervalMonths(),
                        body.dueDays(), invoiceLines(body.lines())
                )
        ));
    }

    @PostMapping("/recurring-invoices/{recurringId}/issue")
    public ResponseEntity<SalesService.InvoiceSummary> issueRecurringInvoice(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String recurringId
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(salesService.issueRecurringInvoice(sessionToken, companyId, recurringId));
    }

    @PostMapping("/recurring-invoices/{recurringId}/active")
    public SalesService.RecurringInvoiceSummary setRecurringInvoiceActive(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String recurringId,
            @Valid @RequestBody RecurringActiveBody body
    ) {
        return salesService.setRecurringInvoiceActive(sessionToken, companyId, recurringId, body.active());
    }

    @PostMapping("/invoices/{invoiceId}/credit-notes")
    public ResponseEntity<SalesService.CreditNoteSummary> createCreditNote(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String invoiceId,
            @Valid @RequestBody CreateCreditNoteBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesService.createCreditNote(
                sessionToken, companyId, invoiceId,
                new SalesService.CreateCreditNoteRequest(
                        body.issuedOn(), body.reason(), body.revenueAccountId(), body.amount(),
                        body.inventoryReturnLines() == null ? List.of() : body.inventoryReturnLines().stream()
                                .map(line -> new com.charvix.service.inventory.InventoryService.ReturnLineRequest(
                                        line.inventoryItemId(), line.warehouseId(), line.quantity()))
                                .toList()
                )
        ));
    }

    @GetMapping("/invoices/{invoiceId}/receipts")
    public List<SalesService.ReceiptSummary> receipts(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String invoiceId
    ) {
        return salesService.receipts(sessionToken, companyId, invoiceId);
    }

    @PostMapping("/receipts/{receiptId}/refunds")
    public ResponseEntity<SalesService.RefundSummary> refundReceipt(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String receiptId,
            @Valid @RequestBody CreateRefundBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesService.refundReceipt(
                sessionToken, companyId, receiptId,
                new SalesService.CreateRefundRequest(body.refundedOn(), body.cashAccountId(), body.amount())
        ));
    }

    @GetMapping("/customer-advances")
    public List<SalesService.AdvanceSummary> advances(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return salesService.advances(sessionToken, companyId);
    }

    @PostMapping("/customers/{customerId}/advances")
    public ResponseEntity<SalesService.AdvanceSummary> recordAdvance(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String customerId,
            @Valid @RequestBody CreateAdvanceBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesService.recordAdvance(
                sessionToken, companyId, customerId,
                new SalesService.CreateAdvanceRequest(body.receivedOn(), body.cashAccountId(), body.amount())
        ));
    }

    @PostMapping("/invoices/{invoiceId}/advance-applications")
    public SalesService.InvoiceSummary applyAdvance(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String invoiceId,
            @Valid @RequestBody ApplyAdvanceBody body
    ) {
        return salesService.applyAdvance(
                sessionToken, companyId, invoiceId,
                new SalesService.ApplyAdvanceRequest(body.advanceId(), body.amount())
        );
    }

    @GetMapping("/reports/receivables")
    public List<SalesService.ReceivableRow> receivables(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return salesService.receivables(sessionToken, companyId);
    }

    public record CreateCustomerBody(
            @NotBlank @Size(max = 160) String name,
            @Email @Size(max = 254) String email,
            @Size(max = 40) String phone,
            @Size(max = 500) String billingAddress
    ) {}

    public record CreateInvoiceBody(
            @NotBlank @Size(max = 36) String customerId,
            @NotNull LocalDate issueDate,
            @NotNull LocalDate dueDate,
            @Size(max = 500) String notes,
            @NotEmpty @Size(max = 100) List<@NotNull @Valid CreateInvoiceLineBody> lines
    ) {}

    public record CreateQuoteBody(
            @NotBlank @Size(max = 36) String customerId,
            @NotNull LocalDate issuedOn,
            @NotNull LocalDate expiresOn,
            @Size(max = 500) String notes,
            @NotEmpty @Size(max = 100) List<@NotNull @Valid CreateInvoiceLineBody> lines
    ) {}

    public record QuoteStatusBody(@NotBlank @Size(max = 16) String status) {}

    public record ConvertQuoteBody(@NotNull LocalDate issueDate, @NotNull LocalDate dueDate) {}

    public record CreateRecurringInvoiceBody(
            @NotBlank @Size(max = 36) String customerId,
            @NotBlank @Size(max = 120) String name,
            @NotNull LocalDate nextIssueOn,
            @Min(1) @Max(12) int intervalMonths,
            @Min(0) @Max(365) int dueDays,
            @NotEmpty @Size(max = 100) List<@NotNull @Valid CreateInvoiceLineBody> lines
    ) {}

    public record RecurringActiveBody(boolean active) {}

    public record CreateCreditNoteBody(
            @NotNull LocalDate issuedOn,
            @NotBlank @Size(max = 240) String reason,
            @NotBlank @Size(max = 36) String revenueAccountId,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 2) BigDecimal amount,
            @Size(max = 100) List<@NotNull @Valid InventoryReturnLineBody> inventoryReturnLines
    ) {}

    public record InventoryReturnLineBody(
            @NotBlank @Size(max = 36) String inventoryItemId,
            @NotBlank @Size(max = 36) String warehouseId,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 4) BigDecimal quantity
    ) {}

    public record CreateRefundBody(
            @NotNull LocalDate refundedOn,
            @NotBlank @Size(max = 36) String cashAccountId,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 2) BigDecimal amount
    ) {}

    public record CreateAdvanceBody(
            @NotNull LocalDate receivedOn,
            @NotBlank @Size(max = 36) String cashAccountId,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 2) BigDecimal amount
    ) {}

    public record ApplyAdvanceBody(
            @NotBlank @Size(max = 36) String advanceId,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 2) BigDecimal amount
    ) {}

    public record CreateInvoiceLineBody(
            @NotBlank @Size(max = 36) String revenueAccountId,
            @NotBlank @Size(max = 240) String description,
            @NotNull @DecimalMin(value = "0.0000", inclusive = false) @Digits(integer = 11, fraction = 4) BigDecimal quantity,
            @NotNull @DecimalMin(value = "0.0000", inclusive = false) @Digits(integer = 11, fraction = 4) BigDecimal unitPrice,
            @Size(max = 36) String taxCodeId,
            @Size(max = 36) String inventoryItemId,
            @Size(max = 36) String warehouseId
    ) {}

    public record CreateReceiptBody(
            @NotBlank @Size(max = 36) String cashAccountId,
            @NotNull LocalDate receivedOn,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) @Digits(integer = 17, fraction = 2) BigDecimal amount
    ) {}

    private static List<SalesService.CreateInvoiceLine> invoiceLines(List<CreateInvoiceLineBody> lines) {
        return lines.stream()
                .map(line -> new SalesService.CreateInvoiceLine(
                        line.revenueAccountId(), line.description(), line.quantity(), line.unitPrice(),
                        line.taxCodeId(), null, null
                ))
                .toList();
    }
}

@RestControllerAdvice(assignableTypes = SalesController.class)
class SalesExceptionHandler {
    @ExceptionHandler(SalesService.SalesUnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(SalesService.SalesAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(SalesService.SalesConflictException.class)
    ResponseEntity<Map<String, String>> conflict(SalesService.SalesConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(SalesService.SalesNotFoundException.class)
    ResponseEntity<Map<String, String>> notFound(SalesService.SalesNotFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
