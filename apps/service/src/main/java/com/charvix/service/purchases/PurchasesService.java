package com.charvix.service.purchases;

import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.charvix.service.inventory.InventoryService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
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
public class PurchasesService {
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;
    private final InventoryService inventoryService;

    public PurchasesService(
            JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper, InventoryService inventoryService
    ) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
        this.inventoryService = inventoryService;
    }

    @Transactional(readOnly = true)
    public List<SupplierSummary> suppliers(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT id, name, email, phone, billing_address, is_active
                FROM charvix_one.suppliers
                WHERE company_id = ?
                ORDER BY name, id
                """,
                (result, row) -> new SupplierSummary(
                        result.getString("id"), result.getString("name"), result.getString("email"),
                        result.getString("phone"), result.getString("billing_address"),
                        result.getBoolean("is_active")
                ),
                companyId
        );
    }

    @Transactional
    public SupplierSummary createSupplier(String sessionToken, String companyId, CreateSupplierRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String id = UUID.randomUUID().toString();
        String name = request.name().trim();
        jdbc.update("""
                INSERT INTO charvix_one.suppliers (id, company_id, name, email, phone, billing_address)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                id, companyId, name, blankToNull(request.email()), blankToNull(request.phone()),
                blankToNull(request.billingAddress())
        );
        writeAudit(companyId, user.getId(), "purchases.supplier.created", Map.of(
                "supplierId", id, "name", name
        ));
        return new SupplierSummary(
                id, name, blankToNull(request.email()), blankToNull(request.phone()),
                blankToNull(request.billingAddress()), true
        );
    }

    @Transactional(readOnly = true)
    public List<PurchaseOrderSummary> purchaseOrders(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT o.id, o.supplier_id, s.name AS supplier_name, o.order_number,
                       o.ordered_on, o.expected_on, o.notes, o.status,
                       COALESCE((SELECT SUM(l.line_total) FROM charvix_one.purchase_order_lines l
                                 WHERE l.purchase_order_id = o.id AND l.company_id = o.company_id), 0) AS total,
                       b.bill_number
                FROM charvix_one.purchase_orders o
                JOIN charvix_one.suppliers s ON s.id = o.supplier_id AND s.company_id = o.company_id
                LEFT JOIN charvix_one.purchase_bills b
                  ON b.purchase_order_id = o.id AND b.company_id = o.company_id
                WHERE o.company_id = ?
                ORDER BY o.ordered_on DESC, o.order_number DESC
                """,
                (result, row) -> new PurchaseOrderSummary(
                        result.getString("id"), result.getString("supplier_id"), result.getString("supplier_name"),
                        result.getString("order_number"), result.getObject("ordered_on", LocalDate.class),
                        result.getObject("expected_on", LocalDate.class), result.getString("notes"),
                        result.getBigDecimal("total"), result.getString("status"), result.getString("bill_number")
                ),
                companyId
        );
    }

    @Transactional
    public PurchaseOrderSummary createPurchaseOrder(
            String sessionToken, String companyId, CreatePurchaseOrderRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.orderedOn().isBefore(year.startsOn()) || request.orderedOn().isAfter(year.endsOn())) {
            throw new PurchasesConflictException("Purchase order date must fall within the active financial year.");
        }
        if (request.expectedOn().isBefore(request.orderedOn())) {
            throw new PurchasesConflictException("Expected date must be on or after the order date.");
        }
        validateSupplier(companyId, request.supplierId());
        if (request.lines() == null || request.lines().isEmpty()) {
            throw new PurchasesConflictException("A purchase order must contain at least one line.");
        }
        String id = UUID.randomUUID().toString();
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.purchase_order_number_seq')", Long.class);
        String number = "PO-" + String.format("%06d", sequence);
        BigDecimal total = BigDecimal.ZERO;
        List<PreparedBillLine> lines = request.lines().stream().map(line -> {
            validateExpenseAccount(companyId, line.expenseAccountId());
            BigDecimal amount = line.quantity().multiply(line.unitPrice()).setScale(2, RoundingMode.HALF_UP);
            if (amount.signum() <= 0) {
                throw new PurchasesConflictException("Each purchase order line must have a positive total.");
            }
            return new PreparedBillLine(line.expenseAccountId(), line.description().trim(),
                    line.quantity(), line.unitPrice(), amount, null, BigDecimal.ZERO,
                    BigDecimal.ZERO, null);
        }).toList();
        for (PreparedBillLine line : lines) total = total.add(line.lineTotal());
        total = total.setScale(2, RoundingMode.HALF_UP);
        jdbc.update("""
                INSERT INTO charvix_one.purchase_orders
                    (id, company_id, supplier_id, order_number, ordered_on, expected_on, notes, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                id, companyId, request.supplierId(), number, request.orderedOn(), request.expectedOn(),
                blankToNull(request.notes()), user.getId()
        );
        for (PreparedBillLine line : lines) {
            jdbc.update("""
                    INSERT INTO charvix_one.purchase_order_lines
                        (id, company_id, purchase_order_id, expense_account_id, description,
                         quantity, unit_price, line_total)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(), companyId, id, line.expenseAccountId(),
                    line.description(), line.quantity(), line.unitPrice(), line.lineTotal()
            );
        }
        writeAudit(companyId, user.getId(), "purchases.order.created", Map.of(
                "purchaseOrderId", id, "orderNumber", number, "supplierId", request.supplierId(), "total", total
        ));
        return new PurchaseOrderSummary(id, request.supplierId(), supplierName(companyId, request.supplierId()),
                number, request.orderedOn(), request.expectedOn(), blankToNull(request.notes()), total, "OPEN", null);
    }

    @Transactional(readOnly = true)
    public List<PurchaseBillSummary> bills(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT b.id, b.supplier_id, s.name AS supplier_name, b.bill_number, b.supplier_reference,
                       b.issue_date, b.due_date, b.total AS subtotal,
                       b.total
                         - COALESCE((SELECT SUM(p.amount) FROM charvix_one.purchase_payments p
                                    WHERE p.bill_id = b.id AND p.company_id = b.company_id), 0)
                         - COALESCE((SELECT SUM(r.amount) FROM charvix_one.purchase_returns r
                                    WHERE r.bill_id = b.id AND r.company_id = b.company_id), 0) AS balance_due
                FROM charvix_one.purchase_bills b
                JOIN charvix_one.suppliers s ON s.id = b.supplier_id AND s.company_id = b.company_id
                WHERE b.company_id = ?
                ORDER BY b.issue_date DESC, b.bill_number DESC
                """,
                (result, row) -> {
                    BigDecimal total = result.getBigDecimal("subtotal");
                    BigDecimal balance = result.getBigDecimal("balance_due").max(BigDecimal.ZERO);
                    return new PurchaseBillSummary(
                            result.getString("id"), result.getString("supplier_id"),
                            result.getString("supplier_name"), result.getString("bill_number"),
                            result.getString("supplier_reference"),
                            result.getObject("issue_date", LocalDate.class),
                            result.getObject("due_date", LocalDate.class), total, balance,
                            billStatus(total, balance)
                    );
                },
                companyId
        );
    }

    @Transactional
    public PurchaseBillSummary createBill(
            String sessionToken, String companyId, CreatePurchaseBillRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.issueDate().isBefore(year.startsOn()) || request.issueDate().isAfter(year.endsOn())) {
            throw new PurchasesConflictException("Bill date must fall within the active financial year.");
        }
        if (request.dueDate().isBefore(request.issueDate())) {
            throw new PurchasesConflictException("Due date must be on or after the bill date.");
        }
        validateSupplier(companyId, request.supplierId());
        if (request.purchaseOrderId() != null) {
            validateOpenPurchaseOrder(companyId, request.purchaseOrderId(), request.supplierId());
        }
        if (request.lines() == null || request.lines().isEmpty()) {
            throw new PurchasesConflictException("A purchase bill must contain at least one line.");
        }
        List<PreparedBillLine> lines = request.lines().stream().map(line -> {
            InventoryService.InventoryItem inventoryItem = null;
            String purchaseAccountId = line.expenseAccountId();
            if (line.inventoryItemId() != null && !line.inventoryItemId().isBlank()) {
                try {
                    inventoryItem = inventoryService.postingItem(companyId, line.inventoryItemId());
                    inventoryService.validateWarehouse(companyId, line.warehouseId());
                } catch (InventoryService.InventoryConflictException conflict) {
                    throw new PurchasesConflictException(conflict.getMessage());
                }
                purchaseAccountId = inventoryItem.inventoryAccountId();
            } else if (line.warehouseId() != null && !line.warehouseId().isBlank()) {
                throw new PurchasesConflictException("Choose an inventory item for the selected warehouse.");
            } else {
                validateExpenseAccount(companyId, purchaseAccountId);
            }
            BigDecimal amount = line.quantity().multiply(line.unitPrice()).setScale(2, RoundingMode.HALF_UP);
            if (amount.signum() <= 0) {
                throw new PurchasesConflictException("Each purchase line must have a positive total.");
            }
            PurchaseTaxCode taxCode = line.taxCodeId() == null ? null : purchaseTaxCode(companyId, line.taxCodeId());
            BigDecimal rate = taxCode == null ? BigDecimal.ZERO : taxCode.rate();
            BigDecimal taxAmount = amount.multiply(rate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            return new PreparedBillLine(UUID.randomUUID().toString(), purchaseAccountId, line.description().trim(),
                    line.quantity(), line.unitPrice(), amount, line.taxCodeId(), rate, taxAmount,
                    taxCode == null ? null : taxCode.accountId(), inventoryItem, line.warehouseId());
        }).toList();
        BigDecimal subtotal = lines.stream().map(PreparedBillLine::lineTotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP);
        BigDecimal taxTotal = lines.stream().map(PreparedBillLine::taxAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP);
        BigDecimal total = subtotal.add(taxTotal);
        String payableAccountId = accountByCode(companyId, "2000", "Accounts payable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.purchase_bill_number_seq')", Long.class);
        String number = "BILL-" + String.format("%06d", sequence);
        String billId = UUID.randomUUID().toString();
        String journalId = UUID.randomUUID().toString();
        String description = "Purchase bill " + number;
        insertJournal(companyId, user.getId(), year.id(), journalId, number, request.issueDate(), description);
        for (PreparedBillLine line : lines) {
            insertJournalLine(companyId, journalId, line.expenseAccountId(), line.description(),
                    line.lineTotal(), BigDecimal.ZERO);
        }
        addTaxJournalLines(companyId, journalId, lines);
        insertJournalLine(companyId, journalId, payableAccountId, description, BigDecimal.ZERO, total);
        jdbc.update("""
                INSERT INTO charvix_one.purchase_bills
                    (id, company_id, supplier_id, bill_number, supplier_reference, issue_date, due_date,
                     notes, subtotal, tax_total, total, status, journal_entry_id, created_by, purchase_order_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)
                """,
                billId, companyId, request.supplierId(), number, blankToNull(request.supplierReference()),
                request.issueDate(), request.dueDate(), blankToNull(request.notes()), subtotal, taxTotal, total,
                journalId, user.getId(), request.purchaseOrderId()
        );
        if (request.purchaseOrderId() != null) {
            jdbc.update("""
                    UPDATE charvix_one.purchase_orders SET status = 'BILLED'
                    WHERE id = ? AND company_id = ? AND status = 'OPEN'
                    """, request.purchaseOrderId(), companyId);
        }
        for (PreparedBillLine line : lines) {
            jdbc.update("""
                    INSERT INTO charvix_one.purchase_bill_lines
                        (id, company_id, bill_id, expense_account_id, description, quantity, unit_price,
                         line_total, tax_code_id, tax_account_id, tax_rate, tax_amount,
                         inventory_item_id, warehouse_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    line.id(), companyId, billId, line.expenseAccountId(),
                    line.description(), line.quantity(), line.unitPrice(), line.lineTotal(),
                    line.taxCodeId(), line.taxAccountId(), line.taxRate(), line.taxAmount(),
                    line.inventoryItem() == null ? null : line.inventoryItem().id(), line.warehouseId()
            );
            if (line.inventoryItem() != null) {
                inventoryService.receiveFromPurchase(
                        companyId, line.inventoryItem(), line.warehouseId(), line.quantity(), line.unitPrice(),
                        request.issueDate(), billId, line.id(), journalId, user.getId()
                );
            }
        }
        String supplierName = supplierName(companyId, request.supplierId());
        writeAudit(companyId, user.getId(), "purchases.bill.created", Map.of(
                "billId", billId, "billNumber", number, "supplierId", request.supplierId(),
                "subtotal", subtotal, "taxTotal", taxTotal, "total", total
        ));
        return new PurchaseBillSummary(
                billId, request.supplierId(), supplierName, number, blankToNull(request.supplierReference()),
                request.issueDate(), request.dueDate(), total, total, "OPEN"
        );
    }

    @Transactional
    public PurchasePaymentSummary recordPayment(
            String sessionToken, String companyId, String billId, CreatePurchasePaymentRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.paidOn().isBefore(year.startsOn()) || request.paidOn().isAfter(year.endsOn())) {
            throw new PurchasesConflictException("Payment date must fall within the active financial year.");
        }
        BillForPayment bill = jdbc.query("""
                SELECT id, bill_number, total AS subtotal,
                       COALESCE(tax_total, 0) AS tax_total
                FROM charvix_one.purchase_bills
                WHERE id = ? AND company_id = ? FOR UPDATE
                """,
                result -> result.next()
                        ? new BillForPayment(result.getString("id"), result.getString("bill_number"),
                                result.getBigDecimal("subtotal"), result.getBigDecimal("tax_total"))
                        : null,
                billId, companyId
        );
        if (bill == null) throw new PurchasesNotFoundException("Purchase bill not found.");
        BigDecimal paid = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM charvix_one.purchase_payments
                WHERE bill_id = ? AND company_id = ?
                """, BigDecimal.class, billId, companyId);
        BigDecimal returned = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM charvix_one.purchase_returns
                WHERE bill_id = ? AND company_id = ?
                """, BigDecimal.class, billId, companyId);
        BigDecimal balance = bill.subtotal()
                .subtract(paid == null ? BigDecimal.ZERO : paid)
                .subtract(returned == null ? BigDecimal.ZERO : returned);
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() <= 0 || amount.compareTo(balance) > 0) {
            throw new PurchasesConflictException(
                    "Payment amount must be greater than zero and no more than the balance due."
            );
        }
        validateCashAccount(companyId, request.cashAccountId());
        String payableAccountId = accountByCode(companyId, "2000", "Accounts payable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.purchase_payment_number_seq')", Long.class);
        String number = "PAY-" + String.format("%06d", sequence);
        String journalId = UUID.randomUUID().toString();
        String description = "Payment " + number + " for " + bill.billNumber();
        insertJournal(companyId, user.getId(), year.id(), journalId, number, request.paidOn(), description);
        insertJournalLine(companyId, journalId, payableAccountId, description, amount, BigDecimal.ZERO);
        insertJournalLine(companyId, journalId, request.cashAccountId(), description, BigDecimal.ZERO, amount);
        String paymentId = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.purchase_payments
                    (id, company_id, bill_id, payment_number, paid_on, amount,
                     cash_account_id, journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                paymentId, companyId, billId, number, request.paidOn(), amount,
                request.cashAccountId(), journalId, user.getId()
        );
        BigDecimal newBalance = balance.subtract(amount);
        writeAudit(companyId, user.getId(), "purchases.payment.recorded", Map.of(
                "paymentId", paymentId, "paymentNumber", number, "billId", billId, "amount", amount
        ));
        return new PurchasePaymentSummary(
                paymentId, billId, number, request.paidOn(), amount,
                newBalance.max(BigDecimal.ZERO), billStatus(bill.subtotal(), newBalance)
        );
    }

    @Transactional
    public PurchaseReturnSummary createReturn(
            String sessionToken, String companyId, String billId, CreatePurchaseReturnRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeFinancialYear(companyId);
        if (request.returnedOn().isBefore(year.startsOn()) || request.returnedOn().isAfter(year.endsOn())) {
            throw new PurchasesConflictException("Return date must fall within the active financial year.");
        }
        BillForPayment bill = jdbc.query("""
                SELECT id, bill_number, total AS subtotal, tax_total
                FROM charvix_one.purchase_bills
                WHERE id = ? AND company_id = ? FOR UPDATE
                """,
                result -> result.next()
                        ? new BillForPayment(result.getString("id"), result.getString("bill_number"),
                                result.getBigDecimal("subtotal"), result.getBigDecimal("tax_total"))
                        : null,
                billId, companyId
        );
        if (bill == null) throw new PurchasesNotFoundException("Purchase bill not found.");
        BigDecimal paid = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM charvix_one.purchase_payments
                WHERE bill_id = ? AND company_id = ?
                """, BigDecimal.class, billId, companyId);
        BigDecimal returned = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM charvix_one.purchase_returns
                WHERE bill_id = ? AND company_id = ?
                """, BigDecimal.class, billId, companyId);
        BigDecimal balance = bill.subtotal()
                .subtract(paid == null ? BigDecimal.ZERO : paid)
                .subtract(returned == null ? BigDecimal.ZERO : returned);
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() <= 0 || amount.compareTo(balance) > 0) {
            throw new PurchasesConflictException(
                    "Return amount must be greater than zero and no more than the unpaid bill balance."
            );
        }
        BigDecimal taxCredit = amount.multiply(bill.taxTotal())
                .divide(bill.subtotal(), 2, RoundingMode.HALF_UP);
        BigDecimal expenseCredit = amount.subtract(taxCredit);
        BigDecimal lineSubtotal = jdbc.queryForObject("""
                SELECT COALESCE(SUM(line_total), 0) FROM charvix_one.purchase_bill_lines
                WHERE company_id = ? AND bill_id = ?
                """, BigDecimal.class, companyId, billId);
        String payableAccountId = accountByCode(companyId, "2000", "Accounts payable");
        long sequence = jdbc.queryForObject("SELECT nextval('charvix_one.purchase_return_number_seq')", Long.class);
        String number = "PR-" + String.format("%06d", sequence);
        String journalId = UUID.randomUUID().toString();
        String description = "Purchase return " + number + " for " + bill.billNumber();
        insertJournal(companyId, user.getId(), year.id(), journalId, number, request.returnedOn(), description);
        insertJournalLine(companyId, journalId, payableAccountId, description, amount, BigDecimal.ZERO);
        insertProportionalCredits(companyId, journalId, billId, "expense_account_id",
                "line_total", expenseCredit, lineSubtotal, "Purchase return");
        if (taxCredit.signum() > 0) {
            insertProportionalCredits(companyId, journalId, billId, "tax_account_id",
                    "tax_amount", taxCredit, bill.taxTotal(), "Purchase tax return");
        }
        String returnId = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.purchase_returns
                    (id, company_id, bill_id, return_number, returned_on, reason, amount, tax_total,
                     journal_entry_id, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                returnId, companyId, billId, number, request.returnedOn(), request.reason().trim(),
                amount, taxCredit, journalId, user.getId()
        );
        List<InventoryService.ReturnValuation> returnedStock;
        try {
            returnedStock = inventoryService.issueSupplierReturn(
                    companyId, billId, returnId, journalId, request.inventoryReturnLines(), user.getId(),
                    request.returnedOn()
            );
        } catch (InventoryService.InventoryConflictException conflict) {
            throw new PurchasesConflictException(conflict.getMessage());
        }
        writeAudit(companyId, user.getId(), "purchases.return.created", Map.of(
                "purchaseReturnId", returnId, "returnNumber", number, "billId", billId,
                "amount", amount, "taxTotal", taxCredit, "inventoryReturnLines", returnedStock.size()
        ));
        return new PurchaseReturnSummary(returnId, billId, number, request.returnedOn(),
                request.reason().trim(), amount, taxCredit);
    }

    @Transactional(readOnly = true)
    public List<PurchaseReturnSummary> purchaseReturns(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT id, bill_id, return_number, returned_on, reason, amount, tax_total
                FROM charvix_one.purchase_returns
                WHERE company_id = ?
                ORDER BY returned_on DESC, return_number DESC
                """,
                (result, row) -> new PurchaseReturnSummary(
                        result.getString("id"), result.getString("bill_id"), result.getString("return_number"),
                        result.getObject("returned_on", LocalDate.class), result.getString("reason"),
                        result.getBigDecimal("amount"), result.getBigDecimal("tax_total")),
                companyId
        );
    }

    @Transactional(readOnly = true)
    public List<PayableRow> payables(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT b.id, b.bill_number, s.name AS supplier_name, b.issue_date, b.due_date, b.total AS subtotal,
                       COALESCE((SELECT SUM(p.amount) FROM charvix_one.purchase_payments p
                                 WHERE p.bill_id = b.id AND p.company_id = b.company_id), 0) AS amount_paid,
                       b.total
                         - COALESCE((SELECT SUM(p.amount) FROM charvix_one.purchase_payments p
                                    WHERE p.bill_id = b.id AND p.company_id = b.company_id), 0)
                         - COALESCE((SELECT SUM(r.amount) FROM charvix_one.purchase_returns r
                                    WHERE r.bill_id = b.id AND r.company_id = b.company_id), 0) AS balance_due
                FROM charvix_one.purchase_bills b
                JOIN charvix_one.suppliers s ON s.id = b.supplier_id AND s.company_id = b.company_id
                WHERE b.company_id = ?
                  AND b.total
                    - COALESCE((SELECT SUM(p.amount) FROM charvix_one.purchase_payments p
                                WHERE p.bill_id = b.id AND p.company_id = b.company_id), 0)
                    - COALESCE((SELECT SUM(r.amount) FROM charvix_one.purchase_returns r
                                WHERE r.bill_id = b.id AND r.company_id = b.company_id), 0) > 0
                ORDER BY b.due_date, b.bill_number
                """,
                (result, row) -> new PayableRow(
                        result.getString("id"), result.getString("bill_number"), result.getString("supplier_name"),
                        result.getObject("issue_date", LocalDate.class), result.getObject("due_date", LocalDate.class),
                        result.getBigDecimal("subtotal"), result.getBigDecimal("amount_paid"),
                        result.getBigDecimal("balance_due")
                ),
                companyId
        );
    }

    private void insertJournal(
            String companyId, String userId, String yearId, String journalId,
            String reference, LocalDate date, String description
    ) {
        jdbc.update("""
                INSERT INTO charvix_one.journal_entries
                    (id, company_id, financial_year_id, reference, entry_date, description, created_by, entry_kind)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'STANDARD')
                """, journalId, companyId, yearId, reference, date, description, userId);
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
                UUID.randomUUID().toString(), companyId, journalId, accountId, description, debit, credit);
    }

    private void insertProportionalCredits(
            String companyId, String journalId, String billId, String accountColumn, String amountColumn,
            BigDecimal creditTotal, BigDecimal sourceTotal, String description
    ) {
        List<CreditAllocation> allocations = jdbc.query("""
                SELECT %s AS account_id, SUM(%s) AS source_amount
                FROM charvix_one.purchase_bill_lines
                WHERE company_id = ? AND bill_id = ? AND %s IS NOT NULL AND %s > 0
                GROUP BY %s ORDER BY %s
                """.formatted(accountColumn, amountColumn, accountColumn, amountColumn, accountColumn, accountColumn),
                (result, row) -> new CreditAllocation(
                        result.getString("account_id"), result.getBigDecimal("source_amount")),
                companyId, billId);
        BigDecimal allocated = BigDecimal.ZERO;
        for (int index = 0; index < allocations.size(); index++) {
            CreditAllocation allocation = allocations.get(index);
            BigDecimal credit = index == allocations.size() - 1
                    ? creditTotal.subtract(allocated)
                    : creditTotal.multiply(allocation.sourceAmount())
                            .divide(sourceTotal, 2, RoundingMode.HALF_UP);
            if (credit.signum() > 0) {
                insertJournalLine(companyId, journalId, allocation.accountId(), description,
                        BigDecimal.ZERO, credit);
            }
            allocated = allocated.add(credit);
        }
    }

    private void validateSupplier(String companyId, String supplierId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.suppliers
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                """, Integer.class, supplierId, companyId);
        if (count == null || count == 0) throw new PurchasesConflictException("Choose an active supplier.");
    }

    private void validateOpenPurchaseOrder(String companyId, String orderId, String supplierId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.purchase_orders o
                WHERE o.id = ? AND o.company_id = ? AND o.supplier_id = ? AND o.status = 'OPEN'
                  AND NOT EXISTS (
                      SELECT 1 FROM charvix_one.purchase_bills b
                      WHERE b.purchase_order_id = o.id AND b.company_id = o.company_id
                  )
                """, Integer.class, orderId, companyId, supplierId);
        if (count == null || count == 0) {
            throw new PurchasesConflictException("Choose an open purchase order for the selected supplier.");
        }
    }

    private void validateExpenseAccount(String companyId, String accountId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = 'EXPENSE' AND is_active = TRUE
                """, Integer.class, accountId, companyId);
        if (count == null || count == 0) {
            throw new PurchasesConflictException("Choose an active expense account for each bill line.");
        }
    }

    private PurchaseTaxCode purchaseTaxCode(String companyId, String taxCodeId) {
        PurchaseTaxCode taxCode = jdbc.query("""
                SELECT id, rate, account_id
                FROM charvix_one.company_tax_codes
                WHERE id = ? AND company_id = ? AND scope = 'PURCHASE' AND is_active = TRUE
                """,
                result -> result.next()
                        ? new PurchaseTaxCode(result.getString("id"), result.getBigDecimal("rate"),
                                result.getString("account_id"))
                        : null,
                taxCodeId, companyId
        );
        if (taxCode == null) {
            throw new PurchasesConflictException("Choose an active purchase tax code for each taxable line.");
        }
        return taxCode;
    }

    private void addTaxJournalLines(String companyId, String journalId, List<PreparedBillLine> lines) {
        Map<String, BigDecimal> amountsByAccount = new java.util.LinkedHashMap<>();
        for (PreparedBillLine line : lines) {
            if (line.taxAmount().signum() > 0) {
                amountsByAccount.merge(line.taxAccountId(), line.taxAmount(), BigDecimal::add);
            }
        }
        for (Map.Entry<String, BigDecimal> entry : amountsByAccount.entrySet()) {
            insertJournalLine(companyId, journalId, entry.getKey(), "Purchase tax", entry.getValue(), BigDecimal.ZERO);
        }
    }

    private void validateCashAccount(String companyId, String accountId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = 'ASSET'
                  AND is_cash_bank = TRUE AND is_active = TRUE
                """, Integer.class, accountId, companyId);
        if (count == null || count == 0) {
            throw new PurchasesConflictException("Choose an active cash or bank account for this payment.");
        }
    }

    private String accountByCode(String companyId, String code, String label) {
        String id = jdbc.query("""
                SELECT id FROM charvix_one.accounts
                WHERE company_id = ? AND code = ? AND is_active = TRUE
                """, result -> result.next() ? result.getString("id") : null, companyId, code);
        if (id == null) throw new PurchasesConflictException(label + " account is missing from this company's chart.");
        return id;
    }

    private String supplierName(String companyId, String supplierId) {
        return jdbc.queryForObject("""
                SELECT name FROM charvix_one.suppliers WHERE id = ? AND company_id = ?
                """, String.class, supplierId, companyId);
    }

    private FinancialYear activeFinancialYear(String companyId) {
        List<FinancialYear> years = jdbc.query("""
                SELECT id, starts_on, ends_on FROM charvix_one.financial_years
                WHERE company_id = ? AND status = 'active'
                """,
                (result, row) -> new FinancialYear(result.getString("id"),
                        result.getObject("starts_on", LocalDate.class),
                        result.getObject("ends_on", LocalDate.class)),
                companyId);
        if (years.size() != 1) throw new PurchasesConflictException("An active financial year is required.");
        return years.getFirst();
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(PurchasesService::unauthenticated);
        Integer membership = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (membership == null || membership == 0) throw new PurchasesAccessDeniedException();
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
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record purchase audit details", impossible);
        }
    }

    private static String billStatus(BigDecimal total, BigDecimal balanceDue) {
        if (balanceDue.signum() <= 0) return "PAID";
        return balanceDue.compareTo(total) < 0 ? "PARTIAL" : "OPEN";
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static PurchasesUnauthenticatedException unauthenticated() {
        return new PurchasesUnauthenticatedException();
    }

    private record PreparedBillLine(
            String id, String expenseAccountId, String description, BigDecimal quantity, BigDecimal unitPrice,
            BigDecimal lineTotal, String taxCodeId, BigDecimal taxRate, BigDecimal taxAmount, String taxAccountId,
            InventoryService.InventoryItem inventoryItem, String warehouseId
    ) {
        private PreparedBillLine(
                String expenseAccountId, String description, BigDecimal quantity, BigDecimal unitPrice,
                BigDecimal lineTotal, String taxCodeId, BigDecimal taxRate, BigDecimal taxAmount, String taxAccountId
        ) {
            this(UUID.randomUUID().toString(), expenseAccountId, description, quantity, unitPrice, lineTotal,
                    taxCodeId, taxRate, taxAmount, taxAccountId, null, null);
        }
    }
    private record PurchaseTaxCode(String id, BigDecimal rate, String accountId) {}
    private record FinancialYear(String id, LocalDate startsOn, LocalDate endsOn) {}
    private record BillForPayment(String id, String billNumber, BigDecimal subtotal, BigDecimal taxTotal) {}
    private record CreditAllocation(String accountId, BigDecimal sourceAmount) {}

    public record CreateSupplierRequest(String name, String email, String phone, String billingAddress) {}
    public record CreatePurchaseBillRequest(
            String supplierId, LocalDate issueDate, LocalDate dueDate, String supplierReference, String notes,
            List<CreatePurchaseBillLine> lines, String purchaseOrderId
    ) {}
    public record CreatePurchaseOrderRequest(
            String supplierId, LocalDate orderedOn, LocalDate expectedOn, String notes,
            List<CreatePurchaseBillLine> lines
    ) {}
    public record CreatePurchaseReturnRequest(
            LocalDate returnedOn, String reason, BigDecimal amount,
            List<InventoryService.ReturnLineRequest> inventoryReturnLines
    ) {
        public CreatePurchaseReturnRequest(LocalDate returnedOn, String reason, BigDecimal amount) {
            this(returnedOn, reason, amount, List.of());
        }
    }
    public record CreatePurchaseBillLine(
            String expenseAccountId, String description, BigDecimal quantity, BigDecimal unitPrice, String taxCodeId,
            String inventoryItemId, String warehouseId
    ) {
        public CreatePurchaseBillLine(
                String expenseAccountId, String description, BigDecimal quantity, BigDecimal unitPrice,
                String taxCodeId
        ) {
            this(expenseAccountId, description, quantity, unitPrice, taxCodeId, null, null);
        }
    }
    public record CreatePurchasePaymentRequest(String cashAccountId, LocalDate paidOn, BigDecimal amount) {}
    public record SupplierSummary(
            String id, String name, String email, String phone, String billingAddress, boolean active
    ) {}
    public record PurchaseBillSummary(
            String id, String supplierId, String supplierName, String billNumber, String supplierReference,
            LocalDate issueDate, LocalDate dueDate, BigDecimal total, BigDecimal balanceDue, String status
    ) {}
    public record PurchasePaymentSummary(
            String id, String billId, String paymentNumber, LocalDate paidOn, BigDecimal amount,
            BigDecimal balanceDue, String status
    ) {}
    public record PayableRow(
            String id, String billNumber, String supplierName, LocalDate issueDate, LocalDate dueDate,
            BigDecimal total, BigDecimal amountPaid, BigDecimal balanceDue
    ) {}
    public record PurchaseOrderSummary(
            String id, String supplierId, String supplierName, String orderNumber, LocalDate orderedOn,
            LocalDate expectedOn, String notes, BigDecimal total, String status, String billNumber
    ) {}
    public record PurchaseReturnSummary(
            String id, String billId, String returnNumber, LocalDate returnedOn, String reason,
            BigDecimal amount, BigDecimal taxTotal
    ) {}

    public static class PurchasesUnauthenticatedException extends RuntimeException {}
    public static class PurchasesAccessDeniedException extends RuntimeException {}
    public static class PurchasesConflictException extends RuntimeException {
        public PurchasesConflictException(String message) { super(message); }
    }
    public static class PurchasesNotFoundException extends RuntimeException {
        public PurchasesNotFoundException(String message) { super(message); }
    }
}
