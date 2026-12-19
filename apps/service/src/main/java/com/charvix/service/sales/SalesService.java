package com.charvix.service.sales;

import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.charvix.service.inventory.InventoryService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class SalesService {
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;
    private final InventoryService inventoryService;

    public SalesService(
            JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper, InventoryService inventoryService
    ) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
        this.inventoryService = inventoryService;
    }

    @Transactional(readOnly = true)
    public List<CustomerSummary> customers(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT id, name, email, phone, billing_address, is_active
                FROM charvix_one.customers
                WHERE company_id = ?
                ORDER BY name, id
                """,
                (result, row) -> new CustomerSummary(
                        result.getString("id"), result.getString("name"), result.getString("email"),
                        result.getString("phone"), result.getString("billing_address"),
                        result.getBoolean("is_active")
                ),
                companyId
        );
    }

    @Transactional
    public CustomerSummary createCustomer(String sessionToken, String companyId, CreateCustomerRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String id = UUID.randomUUID().toString();
        String name = request.name().trim();
        jdbc.update("""
                INSERT INTO charvix_one.customers (id, company_id, name, email, phone, billing_address)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                id, companyId, name, blankToNull(request.email()), blankToNull(request.phone()),
                blankToNull(request.billingAddress())
        );
        writeAudit(companyId, user.getId(), "customer.created", Map.of("customerId", id, "name", name));
        return new CustomerSummary(
                id, name, blankToNull(request.email()), blankToNull(request.phone()),
                blankToNull(request.billingAddress()), true
        );
    }

    @Transactional(readOnly = true)
    public List<InvoiceSummary> invoices(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT i.id, i.customer_id, c.name AS customer_name, i.invoice_number,
                       i.issue_date, i.due_date, i.total AS subtotal, i.status,
                       i.total
                         - COALESCE((SELECT SUM(r.amount) FROM charvix_one.sales_receipts r
                                     WHERE r.invoice_id = i.id AND r.company_id = i.company_id), 0)
                         + COALESCE((SELECT SUM(rf.amount) FROM charvix_one.sales_refunds rf
                                     JOIN charvix_one.sales_receipts sr ON sr.id = rf.receipt_id
                                       AND sr.company_id = rf.company_id
                                     WHERE sr.invoice_id = i.id AND sr.company_id = i.company_id), 0)
                         - COALESCE((SELECT SUM(cn.amount) FROM charvix_one.sales_credit_notes cn
                                     WHERE cn.invoice_id = i.id AND cn.company_id = i.company_id), 0)
                         - COALESCE((SELECT SUM(ap.amount) FROM charvix_one.customer_advance_applications ap
                                     WHERE ap.invoice_id = i.id AND ap.company_id = i.company_id), 0) AS balance_due
                FROM charvix_one.sales_invoices i
                JOIN charvix_one.customers c ON c.id = i.customer_id AND c.company_id = i.company_id
                WHERE i.company_id = ?
                ORDER BY i.issue_date DESC, i.invoice_number DESC
                """,
                (result, row) -> {
                    BigDecimal balance = result.getBigDecimal("balance_due");
                    BigDecimal total = result.getBigDecimal("subtotal");
                    return invoiceSummary(
                            result.getString("id"), result.getString("customer_id"),
                            result.getString("customer_name"), result.getString("invoice_number"),
                            result.getObject("issue_date", LocalDate.class),
                            result.getObject("due_date", LocalDate.class), total,
                            invoiceStatus(total, balance), balance.max(BigDecimal.ZERO)
                    );
                },
                companyId
        );
    }

    @Transactional
    public InvoiceSummary createInvoice(String sessionToken, String companyId, CreateInvoiceRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.issueDate().isBefore(year.startsOn()) || request.issueDate().isAfter(year.endsOn())) {
            throw new SalesConflictException("Invoice date must fall within the active financial year.");
        }
        if (request.dueDate().isBefore(request.issueDate())) {
            throw new SalesConflictException("Due date must be on or after the invoice date.");
        }
        Integer customerExists = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.customers
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                """, Integer.class, request.customerId(), companyId);
        if (customerExists == null || customerExists == 0) {
            throw new SalesConflictException("Choose an active customer for this invoice.");
        }
        if (request.lines() == null || request.lines().isEmpty()) {
            throw new SalesConflictException("An invoice must contain at least one line.");
        }

        List<PreparedInvoiceLine> lines = prepareLines(companyId, request.lines());
        BigDecimal subtotal = lineSubtotal(lines);
        BigDecimal taxTotal = lineTaxTotal(lines);
        BigDecimal total = subtotal.add(taxTotal);

        String receivableAccountId = accountByCode(companyId, "1100", "Accounts receivable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.sales_invoice_number_seq')", Long.class);
        String invoiceNumber = "INV-" + String.format("%06d", sequence);
        String invoiceId = UUID.randomUUID().toString();
        String journalId = UUID.randomUUID().toString();
        String journalDescription = "Invoice " + invoiceNumber;

        insertJournal(companyId, user.getId(), year.id(), journalId, invoiceNumber, request.issueDate(), journalDescription);
        insertJournalLine(companyId, journalId, receivableAccountId, journalDescription, total, BigDecimal.ZERO);
        for (PreparedInvoiceLine line : lines) {
            insertJournalLine(companyId, journalId, line.revenueAccountId(), line.description(),
                    BigDecimal.ZERO, line.lineTotal());
        }
        addTaxJournalLines(companyId, journalId, lines, false);
        for (PreparedInvoiceLine line : lines) {
            if (line.inventoryItem() == null) continue;
            try {
                InventoryService.SaleCost cost = inventoryService.issueForSale(
                        companyId, line.inventoryItem(), line.warehouseId(), line.quantity(), request.issueDate(),
                        invoiceId, line.id(), journalId, user.getId()
                );
                if (cost.cost().signum() > 0) {
                    insertJournalLine(companyId, journalId, cost.cogsAccountId(), line.description(),
                            cost.cost(), BigDecimal.ZERO);
                    insertJournalLine(companyId, journalId, cost.inventoryAccountId(), line.description(),
                            BigDecimal.ZERO, cost.cost());
                }
            } catch (InventoryService.InventoryConflictException conflict) {
                throw new SalesConflictException(conflict.getMessage());
            }
        }

        try {
            jdbc.update("""
                    INSERT INTO charvix_one.sales_invoices
                        (id, company_id, customer_id, invoice_number, issue_date, due_date, notes,
                         subtotal, tax_total, total, status, journal_entry_id, created_by, recurring_invoice_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)
                    """,
                    invoiceId, companyId, request.customerId(), invoiceNumber, request.issueDate(),
                    request.dueDate(), blankToNull(request.notes()), subtotal, taxTotal, total, journalId, user.getId(),
                    request.recurringInvoiceId()
            );
        } catch (DuplicateKeyException duplicate) {
            throw new SalesConflictException("Could not assign a unique invoice number. Please try again.");
        }

        for (PreparedInvoiceLine line : lines) {
            jdbc.update("""
                    INSERT INTO charvix_one.sales_invoice_lines
                        (id, company_id, invoice_id, revenue_account_id, description, quantity, unit_price,
                         line_total, tax_code_id, tax_account_id, tax_rate, tax_amount,
                         inventory_item_id, warehouse_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    line.id(), companyId, invoiceId, line.revenueAccountId(),
                    line.description(), line.quantity(), line.unitPrice(), line.lineTotal(),
                    line.taxCodeId(), line.taxAccountId(), line.taxRate(), line.taxAmount(),
                    line.inventoryItem() == null ? null : line.inventoryItem().id(), line.warehouseId()
            );
        }
        writeAudit(companyId, user.getId(), "sales.invoice.created", Map.of(
                "invoiceId", invoiceId, "invoiceNumber", invoiceNumber,
                "subtotal", subtotal, "taxTotal", taxTotal, "total", total
        ));
        return invoiceSummary(invoiceId, request.customerId(), customerName(companyId, request.customerId()),
                invoiceNumber, request.issueDate(), request.dueDate(), total, "OPEN", total);
    }

    @Transactional
    public ReceiptSummary recordReceipt(
            String sessionToken,
            String companyId,
            String invoiceId,
            CreateReceiptRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.receivedOn().isBefore(year.startsOn()) || request.receivedOn().isAfter(year.endsOn())) {
            throw new SalesConflictException("Receipt date must fall within the active financial year.");
        }
        InvoiceForReceipt invoice = jdbc.query("""
                SELECT id, invoice_number, total AS subtotal, tax_total, status
                FROM charvix_one.sales_invoices
                WHERE id = ? AND company_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new InvoiceForReceipt(
                                result.getString("id"), null, result.getString("invoice_number"),
                                null, null, result.getBigDecimal("subtotal"), result.getBigDecimal("tax_total"),
                                result.getString("status")
                        )
                        : null,
                invoiceId, companyId
        );
        if (invoice == null) throw new SalesNotFoundException("Invoice not found.");
        BigDecimal balanceDue = invoiceBalanceDue(invoiceId, companyId, invoice.subtotal());
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() <= 0 || amount.compareTo(balanceDue) > 0) {
            throw new SalesConflictException("Receipt amount must be greater than zero and no more than the balance due.");
        }
        validateCashAccount(companyId, request.cashAccountId());

        String receivableAccountId = accountByCode(companyId, "1100", "Accounts receivable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.sales_receipt_number_seq')", Long.class);
        String receiptNumber = "REC-" + String.format("%06d", sequence);
        String journalId = UUID.randomUUID().toString();
        String description = "Receipt " + receiptNumber + " for " + invoice.invoiceNumber();
        insertJournal(companyId, user.getId(), year.id(), journalId, receiptNumber, request.receivedOn(), description);
        insertJournalLine(companyId, journalId, request.cashAccountId(), description, amount, BigDecimal.ZERO);
        insertJournalLine(companyId, journalId, receivableAccountId, description, BigDecimal.ZERO, amount);

        String receiptId = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.sales_receipts
                    (id, company_id, invoice_id, receipt_number, received_on, amount,
                     cash_account_id, journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                receiptId, companyId, invoiceId, receiptNumber, request.receivedOn(),
                amount, request.cashAccountId(), journalId, user.getId()
        );
        BigDecimal newBalance = balanceDue.subtract(amount);
        String status = invoiceStatus(invoice.subtotal(), newBalance);
        jdbc.update("""
                UPDATE charvix_one.sales_invoices
                SET status = ?
                WHERE id = ? AND company_id = ?
                """, status, invoiceId, companyId);
        writeAudit(companyId, user.getId(), "sales.receipt.recorded", Map.of(
                "invoiceId", invoiceId, "receiptId", receiptId,
                "receiptNumber", receiptNumber, "amount", amount
        ));
        return new ReceiptSummary(receiptId, invoiceId, receiptNumber, request.receivedOn(), amount,
                newBalance.max(BigDecimal.ZERO), status);
    }

    @Transactional(readOnly = true)
    public List<ReceivableRow> receivables(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT i.id, i.invoice_number, c.name AS customer_name, i.issue_date, i.due_date,
                       i.total AS subtotal,
                       COALESCE((SELECT SUM(r.amount) FROM charvix_one.sales_receipts r
                                 WHERE r.invoice_id = i.id AND r.company_id = i.company_id), 0)
                       - COALESCE((SELECT SUM(rf.amount) FROM charvix_one.sales_refunds rf
                                   JOIN charvix_one.sales_receipts sr ON sr.id = rf.receipt_id
                                     AND sr.company_id = rf.company_id
                                   WHERE sr.invoice_id = i.id AND sr.company_id = i.company_id), 0) AS amount_paid,
                       i.total
                         - COALESCE((SELECT SUM(r.amount) FROM charvix_one.sales_receipts r
                                     WHERE r.invoice_id = i.id AND r.company_id = i.company_id), 0)
                         + COALESCE((SELECT SUM(rf.amount) FROM charvix_one.sales_refunds rf
                                     JOIN charvix_one.sales_receipts sr ON sr.id = rf.receipt_id
                                       AND sr.company_id = rf.company_id
                                     WHERE sr.invoice_id = i.id AND sr.company_id = i.company_id), 0)
                         - COALESCE((SELECT SUM(cn.amount) FROM charvix_one.sales_credit_notes cn
                                     WHERE cn.invoice_id = i.id AND cn.company_id = i.company_id), 0)
                         - COALESCE((SELECT SUM(ap.amount) FROM charvix_one.customer_advance_applications ap
                                     WHERE ap.invoice_id = i.id AND ap.company_id = i.company_id), 0) AS balance_due,
                       i.status
                FROM charvix_one.sales_invoices i
                JOIN charvix_one.customers c ON c.id = i.customer_id AND c.company_id = i.company_id
                WHERE i.company_id = ?
                ORDER BY i.due_date, i.invoice_number
                """,
                (result, row) -> {
                    BigDecimal balance = result.getBigDecimal("balance_due");
                    BigDecimal total = result.getBigDecimal("subtotal");
                    return new ReceivableRow(
                            result.getString("id"), result.getString("invoice_number"),
                            result.getString("customer_name"), result.getObject("issue_date", LocalDate.class),
                            result.getObject("due_date", LocalDate.class), total,
                            result.getBigDecimal("amount_paid"), balance.max(BigDecimal.ZERO),
                            invoiceStatus(total, balance)
                    );
                },
                companyId
        ).stream().filter(row -> row.balanceDue().signum() > 0).toList();
    }

    @Transactional(readOnly = true)
    public List<QuoteSummary> quotes(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT q.id, q.customer_id, c.name AS customer_name, q.quote_number,
                       q.issued_on, q.expires_on, q.total, q.status
                FROM charvix_one.sales_quotes q
                JOIN charvix_one.customers c ON c.id = q.customer_id AND c.company_id = q.company_id
                WHERE q.company_id = ?
                ORDER BY q.issued_on DESC, q.quote_number DESC
                """,
                (result, row) -> new QuoteSummary(
                        result.getString("id"), result.getString("customer_id"),
                        result.getString("customer_name"), result.getString("quote_number"),
                        result.getObject("issued_on", LocalDate.class),
                        result.getObject("expires_on", LocalDate.class),
                        result.getBigDecimal("total"), result.getString("status")
                ),
                companyId
        );
    }

    @Transactional
    public QuoteSummary createQuote(String sessionToken, String companyId, CreateQuoteRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        validateCustomer(companyId, request.customerId());
        if (request.expiresOn().isBefore(request.issuedOn())) {
            throw new SalesConflictException("Quote expiry must be on or after its issue date.");
        }
        List<PreparedInvoiceLine> lines = prepareLines(companyId, request.lines());
        BigDecimal total = lineSubtotal(lines).add(lineTaxTotal(lines));
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.sales_quote_number_seq')", Long.class);
        String quoteNumber = "QUO-" + String.format("%06d", sequence);
        String quoteId = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.sales_quotes
                    (id, company_id, customer_id, quote_number, issued_on, expires_on, notes, total, status, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?)
                """,
                quoteId, companyId, request.customerId(), quoteNumber, request.issuedOn(),
                request.expiresOn(), blankToNull(request.notes()), total, user.getId()
        );
        for (PreparedInvoiceLine line : lines) {
            jdbc.update("""
                    INSERT INTO charvix_one.sales_quote_lines
                        (id, company_id, quote_id, revenue_account_id, description, quantity, unit_price,
                         line_total, tax_code_id, tax_account_id, tax_rate, tax_amount)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(), companyId, quoteId, line.revenueAccountId(),
                    line.description(), line.quantity(), line.unitPrice(), line.lineTotal(),
                    line.taxCodeId(), line.taxAccountId(), line.taxRate(), line.taxAmount()
            );
        }
        writeAudit(companyId, user.getId(), "sales.quote.created", Map.of(
                "quoteId", quoteId, "quoteNumber", quoteNumber, "total", total
        ));
        return new QuoteSummary(quoteId, request.customerId(), customerName(companyId, request.customerId()),
                quoteNumber, request.issuedOn(), request.expiresOn(), total, "DRAFT");
    }

    @Transactional
    public QuoteSummary updateQuoteStatus(String sessionToken, String companyId, String quoteId, String nextStatus) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String normalized = nextStatus.toUpperCase();
        if (!List.of("SENT", "ACCEPTED", "EXPIRED").contains(normalized)) {
            throw new SalesConflictException("Choose a supported quote status.");
        }
        QuoteSummary quote = jdbc.query("""
                SELECT q.id, q.customer_id, c.name AS customer_name, q.quote_number,
                       q.issued_on, q.expires_on, q.total, q.status
                FROM charvix_one.sales_quotes q
                JOIN charvix_one.customers c ON c.id = q.customer_id AND c.company_id = q.company_id
                WHERE q.id = ? AND q.company_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new QuoteSummary(
                                result.getString("id"), result.getString("customer_id"),
                                result.getString("customer_name"), result.getString("quote_number"),
                                result.getObject("issued_on", LocalDate.class),
                                result.getObject("expires_on", LocalDate.class),
                                result.getBigDecimal("total"), result.getString("status")
                        )
                        : null,
                quoteId, companyId
        );
        if (quote == null) throw new SalesNotFoundException("Quote not found.");
        boolean validTransition = (quote.status().equals("DRAFT") && normalized.equals("SENT"))
                || (quote.status().equals("SENT") && normalized.equals("ACCEPTED"))
                || (List.of("DRAFT", "SENT").contains(quote.status()) && normalized.equals("EXPIRED"));
        if (!validTransition) throw new SalesConflictException("That quote status change is not allowed.");
        if (normalized.equals("EXPIRED") && LocalDate.now().isBefore(quote.expiresOn())) {
            throw new SalesConflictException("A quote cannot be expired before its expiry date.");
        }
        jdbc.update("UPDATE charvix_one.sales_quotes SET status = ? WHERE id = ? AND company_id = ?",
                normalized, quoteId, companyId);
        writeAudit(companyId, user.getId(), "sales.quote.status-changed", Map.of(
                "quoteId", quoteId, "from", quote.status(), "to", normalized
        ));
        return new QuoteSummary(quote.id(), quote.customerId(), quote.customerName(), quote.quoteNumber(),
                quote.issuedOn(), quote.expiresOn(), quote.total(), normalized);
    }

    @Transactional
    public InvoiceSummary convertQuote(
            String sessionToken, String companyId, String quoteId, ConvertQuoteRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        QuoteForConversion quote = jdbc.query("""
                SELECT id, customer_id, quote_number, issued_on, expires_on, status
                FROM charvix_one.sales_quotes
                WHERE id = ? AND company_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new QuoteForConversion(
                                result.getString("id"), result.getString("customer_id"),
                                result.getString("quote_number"), result.getObject("issued_on", LocalDate.class),
                                result.getObject("expires_on", LocalDate.class), result.getString("status")
                        )
                        : null,
                quoteId, companyId
        );
        if (quote == null) throw new SalesNotFoundException("Quote not found.");
        if (!quote.status().equals("ACCEPTED")) {
            throw new SalesConflictException("Only accepted quotes can be converted to invoices.");
        }
        if (LocalDate.now().isAfter(quote.expiresOn())) {
            throw new SalesConflictException("This quote has expired.");
        }
        List<CreateInvoiceLine> lines = jdbc.query("""
                SELECT revenue_account_id, description, quantity, unit_price,
                       tax_code_id, tax_rate, tax_account_id
                FROM charvix_one.sales_quote_lines
                WHERE quote_id = ? AND company_id = ?
                ORDER BY id
                """,
                (result, row) -> new CreateInvoiceLine(
                        result.getString("revenue_account_id"), result.getString("description"),
                        result.getBigDecimal("quantity"), result.getBigDecimal("unit_price"),
                        result.getString("tax_code_id"), result.getBigDecimal("tax_rate"),
                        result.getString("tax_account_id")
                ),
                quoteId, companyId
        );
        InvoiceSummary invoice = createInvoice(sessionToken, companyId, new CreateInvoiceRequest(
                quote.customerId(), request.issueDate(), request.dueDate(),
                "Converted from quote " + quote.quoteNumber(), lines, null
        ));
        jdbc.update("UPDATE charvix_one.sales_quotes SET status = 'CONVERTED' WHERE id = ? AND company_id = ?",
                quoteId, companyId);
        writeAudit(companyId, user.getId(), "sales.quote.converted", Map.of(
                "quoteId", quoteId, "invoiceId", invoice.id(), "invoiceNumber", invoice.invoiceNumber()
        ));
        return invoice;
    }

    @Transactional(readOnly = true)
    public List<RecurringInvoiceSummary> recurringInvoices(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT r.id, r.customer_id, c.name AS customer_name, r.name, r.next_issue_on,
                       r.interval_months, r.due_days, r.is_active
                FROM charvix_one.recurring_invoices r
                JOIN charvix_one.customers c ON c.id = r.customer_id AND c.company_id = r.company_id
                WHERE r.company_id = ?
                ORDER BY r.next_issue_on, r.name
                """,
                (result, row) -> new RecurringInvoiceSummary(
                        result.getString("id"), result.getString("customer_id"),
                        result.getString("customer_name"), result.getString("name"),
                        result.getObject("next_issue_on", LocalDate.class),
                        result.getInt("interval_months"), result.getInt("due_days"),
                        result.getBoolean("is_active")
                ),
                companyId
        );
    }

    @Transactional
    public RecurringInvoiceSummary createRecurringInvoice(
            String sessionToken, String companyId, CreateRecurringInvoiceRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        validateCustomer(companyId, request.customerId());
        if (!List.of(1, 2, 3, 6, 12).contains(request.intervalMonths())) {
            throw new SalesConflictException("Choose a monthly, every-two-months, quarterly, twice-yearly, or yearly interval.");
        }
        if (request.dueDays() < 0 || request.dueDays() > 365) {
            throw new SalesConflictException("Due days must be between 0 and 365.");
        }
        List<PreparedInvoiceLine> lines = prepareLines(companyId, request.lines());
        String recurringId = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.recurring_invoices
                    (id, company_id, customer_id, name, next_issue_on, interval_months, due_days, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                recurringId, companyId, request.customerId(), request.name().trim(),
                request.nextIssueOn(), request.intervalMonths(), request.dueDays(), user.getId()
        );
        for (PreparedInvoiceLine line : lines) {
            jdbc.update("""
                    INSERT INTO charvix_one.recurring_invoice_lines
                        (id, company_id, recurring_invoice_id, revenue_account_id, description, quantity, unit_price, tax_code_id)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(), companyId, recurringId, line.revenueAccountId(),
                    line.description(), line.quantity(), line.unitPrice(), line.taxCodeId()
            );
        }
        writeAudit(companyId, user.getId(), "sales.recurring-invoice.created", Map.of(
                "recurringInvoiceId", recurringId, "name", request.name().trim()
        ));
        return new RecurringInvoiceSummary(recurringId, request.customerId(),
                customerName(companyId, request.customerId()), request.name().trim(),
                request.nextIssueOn(), request.intervalMonths(), request.dueDays(), true);
    }

    @Transactional
    public InvoiceSummary issueRecurringInvoice(String sessionToken, String companyId, String recurringId) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        RecurringForIssue recurring = jdbc.query("""
                SELECT id, customer_id, name, next_issue_on, interval_months, due_days
                FROM charvix_one.recurring_invoices
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                FOR UPDATE
                """,
                result -> result.next()
                        ? new RecurringForIssue(
                                result.getString("id"), result.getString("customer_id"), result.getString("name"),
                                result.getObject("next_issue_on", LocalDate.class),
                                result.getInt("interval_months"), result.getInt("due_days")
                        )
                        : null,
                recurringId, companyId
        );
        if (recurring == null) throw new SalesNotFoundException("Active recurring invoice not found.");
        List<CreateInvoiceLine> lines = jdbc.query("""
                SELECT revenue_account_id, description, quantity, unit_price, tax_code_id
                FROM charvix_one.recurring_invoice_lines
                WHERE recurring_invoice_id = ? AND company_id = ?
                ORDER BY id
                """,
                (result, row) -> new CreateInvoiceLine(
                        result.getString("revenue_account_id"), result.getString("description"),
                        result.getBigDecimal("quantity"), result.getBigDecimal("unit_price"),
                        result.getString("tax_code_id"), null, null
                ),
                recurringId, companyId
        );
        InvoiceSummary invoice = createInvoice(sessionToken, companyId, new CreateInvoiceRequest(
                recurring.customerId(), recurring.nextIssueOn(),
                recurring.nextIssueOn().plusDays(recurring.dueDays()),
                recurring.name(), lines, recurringId
        ));
        LocalDate nextIssueOn = recurring.nextIssueOn().plusMonths(recurring.intervalMonths());
        jdbc.update("""
                UPDATE charvix_one.recurring_invoices SET next_issue_on = ?
                WHERE id = ? AND company_id = ?
                """, nextIssueOn, recurringId, companyId);
        writeAudit(companyId, user.getId(), "sales.recurring-invoice.issued", Map.of(
                "recurringInvoiceId", recurringId, "invoiceId", invoice.id(),
                "invoiceNumber", invoice.invoiceNumber(), "nextIssueOn", nextIssueOn
        ));
        return invoice;
    }

    @Transactional
    public RecurringInvoiceSummary setRecurringInvoiceActive(
            String sessionToken, String companyId, String recurringId, boolean active
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        int updated = jdbc.update("""
                UPDATE charvix_one.recurring_invoices SET is_active = ?
                WHERE id = ? AND company_id = ?
                """, active, recurringId, companyId);
        if (updated == 0) throw new SalesNotFoundException("Recurring invoice not found.");
        writeAudit(companyId, user.getId(), "sales.recurring-invoice.status-changed", Map.of(
                "recurringInvoiceId", recurringId, "active", active
        ));
        return recurringInvoices(sessionToken, companyId).stream()
                .filter(recurring -> recurring.id().equals(recurringId))
                .findFirst()
                .orElseThrow(() -> new SalesNotFoundException("Recurring invoice not found."));
    }

    @Transactional
    public CreditNoteSummary createCreditNote(
            String sessionToken, String companyId, String invoiceId, CreateCreditNoteRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.issuedOn().isBefore(year.startsOn()) || request.issuedOn().isAfter(year.endsOn())) {
            throw new SalesConflictException("Credit note date must fall within the active financial year.");
        }
        InvoiceForReceipt invoice = invoiceForUpdate(companyId, invoiceId);
        BigDecimal balance = invoiceBalanceDue(invoiceId, companyId, invoice.subtotal());
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() <= 0 || amount.compareTo(balance) > 0) {
            throw new SalesConflictException("Credit note amount must be greater than zero and no more than the open balance.");
        }
        validateRevenueAccount(companyId, request.revenueAccountId());
        BigDecimal taxCredit = invoice.subtotal().signum() == 0 ? BigDecimal.ZERO
                : amount.multiply(invoice.taxTotal()).divide(invoice.subtotal(), 2, RoundingMode.HALF_UP);
        BigDecimal revenueCredit = amount.subtract(taxCredit);
        String receivableId = accountByCode(companyId, "1100", "Accounts receivable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.sales_credit_note_number_seq')", Long.class);
        String number = "CN-" + String.format("%06d", sequence);
        String journalId = UUID.randomUUID().toString();
        String id = UUID.randomUUID().toString();
        String description = "Credit note " + number + " for " + invoice.invoiceNumber();
        insertJournal(companyId, user.getId(), year.id(), journalId, number, request.issuedOn(), description);
        if (revenueCredit.signum() > 0) {
            insertJournalLine(companyId, journalId, request.revenueAccountId(), request.reason(),
                    revenueCredit, BigDecimal.ZERO);
        }
        addCreditNoteTaxLines(companyId, journalId, invoiceId, taxCredit);
        insertJournalLine(companyId, journalId, receivableId, description, BigDecimal.ZERO, amount);
        jdbc.update("""
                INSERT INTO charvix_one.sales_credit_notes
                    (id, company_id, invoice_id, credit_note_number, issued_on, reason, amount, tax_total,
                     journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                id, companyId, invoiceId, number, request.issuedOn(), request.reason().trim(),
                amount, taxCredit, journalId, user.getId()
        );
        List<InventoryService.ReturnValuation> returnedStock;
        try {
            returnedStock = inventoryService.receiveCustomerReturn(
                    companyId, invoiceId, id, journalId, request.inventoryReturnLines(), user.getId(),
                    request.issuedOn()
            );
        } catch (InventoryService.InventoryConflictException conflict) {
            throw new SalesConflictException(conflict.getMessage());
        }
        for (InventoryService.ReturnValuation returned : returnedStock) {
            if (returned.totalCost().signum() == 0) continue;
            insertJournalLine(companyId, journalId, returned.inventoryAccountId(), description,
                    returned.totalCost(), BigDecimal.ZERO);
            insertJournalLine(companyId, journalId, returned.cogsAccountId(), description,
                    BigDecimal.ZERO, returned.totalCost());
        }
        writeAudit(companyId, user.getId(), "sales.credit-note.created", Map.of(
                "creditNoteId", id, "creditNoteNumber", number, "invoiceId", invoiceId, "amount", amount,
                "inventoryReturnLines", returnedStock.size()
        ));
        return new CreditNoteSummary(id, invoiceId, number, request.issuedOn(), request.reason().trim(),
                amount, balance.subtract(amount).max(BigDecimal.ZERO));
    }

    @Transactional(readOnly = true)
    public List<ReceiptSummary> receipts(String sessionToken, String companyId, String invoiceId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT r.id, r.invoice_id, r.receipt_number, r.received_on, r.amount,
                       r.amount - COALESCE(SUM(f.amount), 0) AS refundable
                FROM charvix_one.sales_receipts r
                LEFT JOIN charvix_one.sales_refunds f ON f.receipt_id = r.id AND f.company_id = r.company_id
                WHERE r.company_id = ? AND r.invoice_id = ?
                GROUP BY r.id, r.invoice_id, r.receipt_number, r.received_on, r.amount
                ORDER BY r.received_on, r.receipt_number
                """,
                (result, row) -> new ReceiptSummary(
                        result.getString("id"), result.getString("invoice_id"), result.getString("receipt_number"),
                        result.getObject("received_on", LocalDate.class), result.getBigDecimal("amount"),
                        result.getBigDecimal("refundable"), "RECEIVED"
                ),
                companyId, invoiceId
        );
    }

    @Transactional
    public RefundSummary refundReceipt(
            String sessionToken, String companyId, String receiptId, CreateRefundRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.refundedOn().isBefore(year.startsOn()) || request.refundedOn().isAfter(year.endsOn())) {
            throw new SalesConflictException("Refund date must fall within the active financial year.");
        }
        ReceiptForRefund receipt = jdbc.query("""
                SELECT id, invoice_id, receipt_number, amount
                FROM charvix_one.sales_receipts
                WHERE id = ? AND company_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new ReceiptForRefund(result.getString("id"), result.getString("invoice_id"),
                                result.getString("receipt_number"), result.getBigDecimal("amount"))
                        : null,
                receiptId, companyId
        );
        if (receipt == null) throw new SalesNotFoundException("Receipt not found.");
        BigDecimal refunded = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM charvix_one.sales_refunds
                WHERE receipt_id = ? AND company_id = ?
                """, BigDecimal.class, receiptId, companyId);
        BigDecimal refundable = receipt.amount().subtract(refunded == null ? BigDecimal.ZERO : refunded);
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() <= 0 || amount.compareTo(refundable) > 0) {
            throw new SalesConflictException("Refund amount must be greater than zero and no more than the unrefunded receipt balance.");
        }
        validateCashAccount(companyId, request.cashAccountId());
        String receivableId = accountByCode(companyId, "1100", "Accounts receivable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.sales_refund_number_seq')", Long.class);
        String number = "REF-" + String.format("%06d", sequence);
        String journalId = UUID.randomUUID().toString();
        String description = "Refund " + number + " for receipt " + receipt.receiptNumber();
        insertJournal(companyId, user.getId(), year.id(), journalId, number, request.refundedOn(), description);
        insertJournalLine(companyId, journalId, receivableId, description, amount, BigDecimal.ZERO);
        insertJournalLine(companyId, journalId, request.cashAccountId(), description, BigDecimal.ZERO, amount);
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.sales_refunds
                    (id, company_id, receipt_id, refund_number, refunded_on, amount, cash_account_id, journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                id, companyId, receiptId, number, request.refundedOn(), amount,
                request.cashAccountId(), journalId, user.getId()
        );
        writeAudit(companyId, user.getId(), "sales.refund.recorded", Map.of(
                "refundId", id, "refundNumber", number, "receiptId", receiptId, "amount", amount
        ));
        return new RefundSummary(id, receipt.invoiceId(), receiptId, number, request.refundedOn(), amount,
                refundable.subtract(amount));
    }

    @Transactional
    public AdvanceSummary recordAdvance(
            String sessionToken, String companyId, String customerId, CreateAdvanceRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.receivedOn().isBefore(year.startsOn()) || request.receivedOn().isAfter(year.endsOn())) {
            throw new SalesConflictException("Advance date must fall within the active financial year.");
        }
        validateCustomer(companyId, customerId);
        validateCashAccount(companyId, request.cashAccountId());
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        String receivableId = accountByCode(companyId, "1100", "Accounts receivable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.sales_advance_number_seq')", Long.class);
        String number = "ADV-" + String.format("%06d", sequence);
        String journalId = UUID.randomUUID().toString();
        String description = "Customer advance " + number;
        insertJournal(companyId, user.getId(), year.id(), journalId, number, request.receivedOn(), description);
        insertJournalLine(companyId, journalId, request.cashAccountId(), description, amount, BigDecimal.ZERO);
        insertJournalLine(companyId, journalId, receivableId, description, BigDecimal.ZERO, amount);
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.customer_advances
                    (id, company_id, customer_id, advance_number, received_on, amount, cash_account_id, journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                id, companyId, customerId, number, request.receivedOn(), amount,
                request.cashAccountId(), journalId, user.getId()
        );
        writeAudit(companyId, user.getId(), "sales.advance.recorded", Map.of(
                "advanceId", id, "advanceNumber", number, "customerId", customerId, "amount", amount
        ));
        return new AdvanceSummary(id, customerId, number, request.receivedOn(), amount, amount);
    }

    @Transactional(readOnly = true)
    public List<AdvanceSummary> advances(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT a.id, a.customer_id, a.advance_number, a.received_on, a.amount,
                       a.amount - COALESCE(SUM(ap.amount), 0) AS available
                FROM charvix_one.customer_advances a
                LEFT JOIN charvix_one.customer_advance_applications ap
                  ON ap.advance_id = a.id AND ap.company_id = a.company_id
                WHERE a.company_id = ?
                GROUP BY a.id, a.customer_id, a.advance_number, a.received_on, a.amount
                ORDER BY a.received_on DESC, a.advance_number DESC
                """,
                (result, row) -> new AdvanceSummary(
                        result.getString("id"), result.getString("customer_id"),
                        result.getString("advance_number"), result.getObject("received_on", LocalDate.class),
                        result.getBigDecimal("amount"), result.getBigDecimal("available")
                ),
                companyId
        );
    }

    @Transactional
    public InvoiceSummary applyAdvance(
            String sessionToken, String companyId, String invoiceId, ApplyAdvanceRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        InvoiceForReceipt invoice = invoiceForUpdate(companyId, invoiceId);
        BigDecimal outstanding = invoiceBalanceDue(invoiceId, companyId, invoice.subtotal());
        AdvanceForApplication advance = jdbc.query("""
                SELECT a.id, a.customer_id, a.amount
                FROM charvix_one.customer_advances a
                WHERE a.id = ? AND a.company_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new AdvanceForApplication(
                                result.getString("id"), result.getString("customer_id"), result.getBigDecimal("amount"))
                        : null,
                request.advanceId(), companyId
        );
        if (advance == null) throw new SalesNotFoundException("Customer advance not found.");
        if (!advance.customerId().equals(invoice.customerId())) {
            throw new SalesConflictException("An advance can only be applied to an invoice for the same customer.");
        }
        BigDecimal alreadyApplied = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM charvix_one.customer_advance_applications
                WHERE advance_id = ? AND company_id = ?
                """, BigDecimal.class, advance.id(), companyId);
        BigDecimal available = advance.amount().subtract(alreadyApplied == null ? BigDecimal.ZERO : alreadyApplied);
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() <= 0 || amount.compareTo(available) > 0 || amount.compareTo(outstanding) > 0) {
            throw new SalesConflictException("Application amount must be positive and no more than the available advance and invoice balance.");
        }
        jdbc.update("""
                INSERT INTO charvix_one.customer_advance_applications
                    (id, company_id, advance_id, invoice_id, amount, created_by)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                UUID.randomUUID().toString(), companyId, advance.id(), invoiceId, amount, user.getId()
        );
        writeAudit(companyId, user.getId(), "sales.advance.applied", Map.of(
                "advanceId", advance.id(), "invoiceId", invoiceId, "amount", amount
        ));
        BigDecimal balance = outstanding.subtract(amount);
        return invoiceSummary(invoice.id(), invoice.customerId(), customerName(companyId, invoice.customerId()),
                invoice.invoiceNumber(), invoice.issueDate(), invoice.dueDate(), invoice.subtotal(),
                invoiceStatus(invoice.subtotal(), balance), balance.max(BigDecimal.ZERO));
    }

    private void insertJournal(
            String companyId, String userId, String financialYearId, String journalId,
            String reference, LocalDate entryDate, String description
    ) {
        jdbc.update("""
                INSERT INTO charvix_one.journal_entries
                    (id, company_id, financial_year_id, reference, entry_date, description, created_by, entry_kind)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'STANDARD')
                """,
                journalId, companyId, financialYearId, reference, entryDate, description, userId
        );
    }

    private void insertJournalLine(
            String companyId, String journalId, String accountId, String description,
            BigDecimal debit, BigDecimal credit
    ) {
        jdbc.update("""
                INSERT INTO charvix_one.journal_lines
                    (id, company_id, journal_entry_id, account_id, description, debit, credit)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                UUID.randomUUID().toString(), companyId, journalId, accountId, description, debit, credit
        );
    }

    private void validateRevenueAccount(String companyId, String accountId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = 'REVENUE' AND is_active = TRUE
                """, Integer.class, accountId, companyId);
        if (count == null || count == 0) {
            throw new SalesConflictException("Choose an active revenue account for each invoice line.");
        }
    }

    private void validateCustomer(String companyId, String customerId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.customers
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                """, Integer.class, customerId, companyId);
        if (count == null || count == 0) {
            throw new SalesConflictException("Choose an active customer for this sales document.");
        }
    }

    private List<PreparedInvoiceLine> prepareLines(String companyId, List<CreateInvoiceLine> lines) {
        if (lines == null || lines.isEmpty()) {
            throw new SalesConflictException("A sales document must contain at least one line.");
        }
        return lines.stream().map(line -> {
            InventoryService.InventoryItem inventoryItem = null;
            String revenueAccountId = line.revenueAccountId();
            if (line.inventoryItemId() != null && !line.inventoryItemId().isBlank()) {
                try {
                    inventoryItem = inventoryService.postingItem(companyId, line.inventoryItemId());
                    inventoryService.validateWarehouse(companyId, line.warehouseId());
                } catch (InventoryService.InventoryConflictException conflict) {
                    throw new SalesConflictException(conflict.getMessage());
                }
                revenueAccountId = inventoryItem.revenueAccountId();
            } else if (line.warehouseId() != null && !line.warehouseId().isBlank()) {
                throw new SalesConflictException("Choose an inventory item for the selected warehouse.");
            }
            validateRevenueAccount(companyId, revenueAccountId);
            BigDecimal lineTotal = line.quantity().multiply(line.unitPrice()).setScale(2, RoundingMode.HALF_UP);
            if (lineTotal.signum() <= 0) {
                throw new SalesConflictException("Each sales line must have a positive total.");
            }
            SalesTaxCode taxCode = line.taxCodeId() == null ? null
                    : line.taxRateOverride() == null
                    ? salesTaxCode(companyId, line.taxCodeId())
                    : salesTaxCodeSnapshot(companyId, line.taxCodeId(), line.taxAccountIdOverride());
            BigDecimal rate = line.taxCodeId() == null ? BigDecimal.ZERO
                    : line.taxRateOverride() == null ? taxCode.rate() : line.taxRateOverride();
            BigDecimal taxAmount = lineTotal.multiply(rate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            return new PreparedInvoiceLine(UUID.randomUUID().toString(), revenueAccountId, line.description().trim(),
                    line.quantity(), line.unitPrice(), lineTotal, line.taxCodeId(), rate, taxAmount,
                    line.taxAccountIdOverride() == null ? taxCode == null ? null : taxCode.accountId()
                            : line.taxAccountIdOverride(), inventoryItem, line.warehouseId());
        }).toList();
    }

    private SalesTaxCode salesTaxCode(String companyId, String taxCodeId) {
        SalesTaxCode taxCode = jdbc.query("""
                SELECT id, rate, account_id
                FROM charvix_one.company_tax_codes
                WHERE id = ? AND company_id = ? AND scope = 'SALES' AND is_active = TRUE
                """,
                result -> result.next()
                        ? new SalesTaxCode(result.getString("id"), result.getBigDecimal("rate"),
                                result.getString("account_id"))
                        : null,
                taxCodeId, companyId
        );
        if (taxCode == null) throw new SalesConflictException("Choose an active sales tax code for each taxable line.");
        return taxCode;
    }

    private SalesTaxCode salesTaxCodeSnapshot(String companyId, String taxCodeId, String accountId) {
        Integer validCode = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_tax_codes
                WHERE id = ? AND company_id = ? AND scope = 'SALES'
                """, Integer.class, taxCodeId, companyId);
        if (validCode == null || validCode == 0 || accountId == null) {
            throw new SalesConflictException("The quote tax code is no longer available for conversion.");
        }
        return new SalesTaxCode(taxCodeId, BigDecimal.ZERO, accountId);
    }

    private BigDecimal lineSubtotal(List<PreparedInvoiceLine> lines) {
        return lines.stream().map(PreparedInvoiceLine::lineTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP);
    }

    private BigDecimal lineTaxTotal(List<PreparedInvoiceLine> lines) {
        return lines.stream().map(PreparedInvoiceLine::taxAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP);
    }

    private void addTaxJournalLines(
            String companyId, String journalId, List<PreparedInvoiceLine> lines, boolean debit
    ) {
        Map<String, BigDecimal> amountsByAccount = new java.util.LinkedHashMap<>();
        for (PreparedInvoiceLine line : lines) {
            if (line.taxAmount().signum() > 0) {
                amountsByAccount.merge(line.taxAccountId(), line.taxAmount(), BigDecimal::add);
            }
        }
        for (Map.Entry<String, BigDecimal> entry : amountsByAccount.entrySet()) {
            insertJournalLine(companyId, journalId, entry.getKey(), "Tax",
                    debit ? entry.getValue() : BigDecimal.ZERO,
                    debit ? BigDecimal.ZERO : entry.getValue());
        }
    }

    private InvoiceForReceipt invoiceForUpdate(String companyId, String invoiceId) {
        InvoiceForReceipt invoice = jdbc.query("""
                SELECT id, customer_id, invoice_number, issue_date, due_date,
                       total AS subtotal, tax_total, status
                FROM charvix_one.sales_invoices
                WHERE id = ? AND company_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new InvoiceForReceipt(
                                result.getString("id"), result.getString("customer_id"),
                                result.getString("invoice_number"), result.getObject("issue_date", LocalDate.class),
                                result.getObject("due_date", LocalDate.class), result.getBigDecimal("subtotal"),
                                result.getBigDecimal("tax_total"),
                                result.getString("status"))
                        : null,
                invoiceId, companyId
        );
        if (invoice == null) throw new SalesNotFoundException("Invoice not found.");
        return invoice;
    }

    private BigDecimal invoiceBalanceDue(String invoiceId, String companyId, BigDecimal subtotal) {
        BigDecimal balance = jdbc.queryForObject("""
                SELECT ? - COALESCE((SELECT SUM(r.amount) FROM charvix_one.sales_receipts r
                                     WHERE r.invoice_id = ? AND r.company_id = ?), 0)
                         + COALESCE((SELECT SUM(rf.amount) FROM charvix_one.sales_refunds rf
                                     JOIN charvix_one.sales_receipts sr ON sr.id = rf.receipt_id
                                       AND sr.company_id = rf.company_id
                                     WHERE sr.invoice_id = ? AND sr.company_id = ?), 0)
                         - COALESCE((SELECT SUM(cn.amount) FROM charvix_one.sales_credit_notes cn
                                     WHERE cn.invoice_id = ? AND cn.company_id = ?), 0)
                         - COALESCE((SELECT SUM(ap.amount) FROM charvix_one.customer_advance_applications ap
                                     WHERE ap.invoice_id = ? AND ap.company_id = ?), 0)
                """,
                BigDecimal.class,
                subtotal, invoiceId, companyId, invoiceId, companyId,
                invoiceId, companyId, invoiceId, companyId
        );
        return balance == null ? BigDecimal.ZERO : balance;
    }

    private void addCreditNoteTaxLines(
            String companyId, String journalId, String invoiceId, BigDecimal taxCredit
    ) {
        if (taxCredit.signum() == 0) return;
        List<TaxAccountAmount> originalTax = jdbc.query("""
                SELECT tax_account_id, SUM(tax_amount) AS tax_amount
                FROM charvix_one.sales_invoice_lines
                WHERE company_id = ? AND invoice_id = ? AND tax_account_id IS NOT NULL AND tax_amount > 0
                GROUP BY tax_account_id
                ORDER BY tax_account_id
                """,
                (result, row) -> new TaxAccountAmount(
                        result.getString("tax_account_id"), result.getBigDecimal("tax_amount")),
                companyId, invoiceId
        );
        if (originalTax.isEmpty()) {
            throw new SalesConflictException("This taxed invoice is missing its original tax account details.");
        }
        BigDecimal originalTaxTotal = originalTax.stream().map(TaxAccountAmount::amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal applied = BigDecimal.ZERO;
        for (int index = 0; index < originalTax.size(); index++) {
            TaxAccountAmount tax = originalTax.get(index);
            BigDecimal amount = index == originalTax.size() - 1
                    ? taxCredit.subtract(applied)
                    : tax.amount().multiply(taxCredit).divide(originalTaxTotal, 2, RoundingMode.HALF_UP);
            if (amount.signum() > 0) {
                insertJournalLine(companyId, journalId, tax.accountId(), "Tax on credit note",
                        amount, BigDecimal.ZERO);
            }
            applied = applied.add(amount);
        }
    }

    private String invoiceStatus(BigDecimal total, BigDecimal balanceDue) {
        if (balanceDue.signum() <= 0) return "PAID";
        if (balanceDue.compareTo(total) < 0) return "PARTIAL";
        return "OPEN";
    }

    private void validateCashAccount(String companyId, String accountId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = 'ASSET'
                  AND is_cash_bank = TRUE AND is_active = TRUE
                """, Integer.class, accountId, companyId);
        if (count == null || count == 0) {
            throw new SalesConflictException("Choose an active cash or bank account for the receipt.");
        }
    }

    private String accountByCode(String companyId, String code, String label) {
        String id = jdbc.query("""
                SELECT id FROM charvix_one.accounts
                WHERE company_id = ? AND code = ? AND account_type = 'ASSET' AND is_active = TRUE
                """,
                result -> result.next() ? result.getString("id") : null,
                companyId, code
        );
        if (id == null) throw new SalesConflictException(label + " account is missing from this company's chart.");
        return id;
    }

    private String customerName(String companyId, String customerId) {
        return jdbc.queryForObject("""
                SELECT name FROM charvix_one.customers WHERE id = ? AND company_id = ?
                """, String.class, customerId, companyId);
    }

    private InvoiceSummary invoiceSummary(java.sql.ResultSet result) throws java.sql.SQLException {
        return invoiceSummary(
                result.getString("id"), result.getString("customer_id"), result.getString("customer_name"),
                result.getString("invoice_number"), result.getObject("issue_date", LocalDate.class),
                result.getObject("due_date", LocalDate.class), result.getBigDecimal("subtotal"),
                result.getString("status"), result.getBigDecimal("balance_due")
        );
    }

    private InvoiceSummary invoiceSummary(
            String id, String customerId, String customerName, String number, LocalDate issueDate,
            LocalDate dueDate, BigDecimal total, String status, BigDecimal balanceDue
    ) {
        return new InvoiceSummary(id, customerId, customerName, number, issueDate, dueDate, total, balanceDue, status);
    }

    private FinancialYear activeFinancialYear(String companyId) {
        List<FinancialYear> years = jdbc.query("""
                SELECT id, starts_on, ends_on FROM charvix_one.financial_years
                WHERE company_id = ? AND status = 'active'
                """,
                (result, row) -> new FinancialYear(
                        result.getString("id"),
                        result.getObject("starts_on", LocalDate.class),
                        result.getObject("ends_on", LocalDate.class)
                ),
                companyId
        );
        if (years.size() != 1) throw new SalesConflictException("An active financial year is required.");
        return years.getFirst();
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(SalesService::unauthenticated);
        Integer membership = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (membership == null || membership == 0) throw new SalesAccessDeniedException();
        return user;
    }

    private void lockCompany(String companyId) {
        jdbc.queryForObject("SELECT id FROM charvix_one.companies WHERE id = ? FOR UPDATE", String.class, companyId);
    }

    private void writeAudit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """,
                    companyId, userId, event, objectMapper.writeValueAsString(details)
            );
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record sales audit details", impossible);
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static SalesUnauthenticatedException unauthenticated() {
        return new SalesUnauthenticatedException();
    }

    private record PreparedInvoiceLine(
            String id, String revenueAccountId, String description, BigDecimal quantity, BigDecimal unitPrice,
            BigDecimal lineTotal, String taxCodeId, BigDecimal taxRate, BigDecimal taxAmount, String taxAccountId,
            InventoryService.InventoryItem inventoryItem, String warehouseId
    ) {}
    private record SalesTaxCode(String id, BigDecimal rate, String accountId) {}
    private record TaxAccountAmount(String accountId, BigDecimal amount) {}
    private record FinancialYear(String id, LocalDate startsOn, LocalDate endsOn) {}
    private record InvoiceForReceipt(
            String id, String customerId, String invoiceNumber, LocalDate issueDate,
            LocalDate dueDate, BigDecimal subtotal, BigDecimal taxTotal, String status
    ) {}
    private record QuoteForConversion(
            String id, String customerId, String quoteNumber, LocalDate issuedOn, LocalDate expiresOn, String status
    ) {}
    private record RecurringForIssue(
            String id, String customerId, String name, LocalDate nextIssueOn, int intervalMonths, int dueDays
    ) {}
    private record ReceiptForRefund(String id, String invoiceId, String receiptNumber, BigDecimal amount) {}
    private record AdvanceForApplication(String id, String customerId, BigDecimal amount) {}

    public record CreateCustomerRequest(String name, String email, String phone, String billingAddress) {}
    public record CreateInvoiceRequest(
            String customerId, LocalDate issueDate, LocalDate dueDate, String notes,
            List<CreateInvoiceLine> lines, String recurringInvoiceId
    ) {}
    public record CreateInvoiceLine(
            String revenueAccountId, String description, BigDecimal quantity, BigDecimal unitPrice,
            String taxCodeId, BigDecimal taxRateOverride, String taxAccountIdOverride,
            String inventoryItemId, String warehouseId
    ) {
        public CreateInvoiceLine(
                String revenueAccountId, String description, BigDecimal quantity, BigDecimal unitPrice,
                String taxCodeId, BigDecimal taxRateOverride, String taxAccountIdOverride
        ) {
            this(revenueAccountId, description, quantity, unitPrice, taxCodeId, taxRateOverride,
                    taxAccountIdOverride, null, null);
        }
    }
    public record CreateReceiptRequest(String cashAccountId, LocalDate receivedOn, BigDecimal amount) {}
    public record CreateQuoteRequest(
            String customerId, LocalDate issuedOn, LocalDate expiresOn, String notes, List<CreateInvoiceLine> lines
    ) {}
    public record ConvertQuoteRequest(LocalDate issueDate, LocalDate dueDate) {}
    public record CreateRecurringInvoiceRequest(
            String customerId, String name, LocalDate nextIssueOn, int intervalMonths,
            int dueDays, List<CreateInvoiceLine> lines
    ) {}
    public record CreateCreditNoteRequest(
            LocalDate issuedOn, String reason, String revenueAccountId, BigDecimal amount,
            List<InventoryService.ReturnLineRequest> inventoryReturnLines
    ) {
        public CreateCreditNoteRequest(
                LocalDate issuedOn, String reason, String revenueAccountId, BigDecimal amount
        ) {
            this(issuedOn, reason, revenueAccountId, amount, List.of());
        }
    }
    public record CreateRefundRequest(
            LocalDate refundedOn, String cashAccountId, BigDecimal amount
    ) {}
    public record CreateAdvanceRequest(LocalDate receivedOn, String cashAccountId, BigDecimal amount) {}
    public record ApplyAdvanceRequest(String advanceId, BigDecimal amount) {}
    public record CustomerSummary(String id, String name, String email, String phone, String billingAddress, boolean active) {}
    public record InvoiceSummary(
            String id, String customerId, String customerName, String invoiceNumber, LocalDate issueDate,
            LocalDate dueDate, BigDecimal total, BigDecimal balanceDue, String status
    ) {}
    public record ReceiptSummary(
            String id, String invoiceId, String receiptNumber, LocalDate receivedOn,
            BigDecimal amount, BigDecimal balanceDue, String status
    ) {}
    public record ReceivableRow(
            String id, String invoiceNumber, String customerName, LocalDate issueDate, LocalDate dueDate,
            BigDecimal total, BigDecimal amountPaid, BigDecimal balanceDue, String status
    ) {}
    public record QuoteSummary(
            String id, String customerId, String customerName, String quoteNumber,
            LocalDate issuedOn, LocalDate expiresOn, BigDecimal total, String status
    ) {}
    public record RecurringInvoiceSummary(
            String id, String customerId, String customerName, String name, LocalDate nextIssueOn,
            int intervalMonths, int dueDays, boolean active
    ) {}
    public record CreditNoteSummary(
            String id, String invoiceId, String creditNoteNumber, LocalDate issuedOn,
            String reason, BigDecimal amount, BigDecimal balanceDue
    ) {}
    public record RefundSummary(
            String id, String invoiceId, String receiptId, String refundNumber,
            LocalDate refundedOn, BigDecimal amount, BigDecimal refundable
    ) {}
    public record AdvanceSummary(
            String id, String customerId, String advanceNumber, LocalDate receivedOn,
            BigDecimal amount, BigDecimal available
    ) {}

    public static class SalesUnauthenticatedException extends RuntimeException {}
    public static class SalesAccessDeniedException extends RuntimeException {}
    public static class SalesConflictException extends RuntimeException {
        public SalesConflictException(String message) { super(message); }
    }
    public static class SalesNotFoundException extends RuntimeException {
        public SalesNotFoundException(String message) { super(message); }
    }
}
