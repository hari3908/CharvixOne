package com.charvix.service.taxes;

import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class TaxService {
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public TaxService(JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<TaxCodeSummary> taxCodes(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT t.id, t.code, t.name, t.scope, t.rate, t.account_id,
                       a.code AS account_code, a.name AS account_name, t.is_active
                FROM charvix_one.company_tax_codes t
                JOIN charvix_one.accounts a ON a.id = t.account_id AND a.company_id = t.company_id
                WHERE t.company_id = ?
                ORDER BY t.scope, t.code, t.id
                """,
                (result, row) -> new TaxCodeSummary(
                        result.getString("id"), result.getString("code"), result.getString("name"),
                        result.getString("scope"), result.getBigDecimal("rate"), result.getString("account_id"),
                        result.getString("account_code"), result.getString("account_name"),
                        result.getBoolean("is_active")
                ),
                companyId
        );
    }

    @Transactional
    public TaxCodeSummary createTaxCode(String sessionToken, String companyId, CreateTaxCodeRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String scope = request.scope().trim().toUpperCase();
        if (!scope.equals("SALES") && !scope.equals("PURCHASE")) {
            throw new TaxConflictException("Tax scope must be SALES or PURCHASE.");
        }
        String expectedAccountType = scope.equals("SALES") ? "LIABILITY" : "ASSET";
        Integer validAccount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = ? AND is_active = TRUE
                  AND (? <> 'PURCHASE' OR is_cash_bank = FALSE)
                """, Integer.class, request.accountId(), companyId, expectedAccountType, scope);
        if (validAccount == null || validAccount == 0) {
            throw new TaxConflictException(scope.equals("SALES")
                    ? "Choose an active liability account for sales tax."
                    : "Choose an active non-cash asset account for purchase tax.");
        }
        String id = UUID.randomUUID().toString();
        String code = request.code().trim().toUpperCase();
        String name = request.name().trim();
        BigDecimal rate = request.rate().stripTrailingZeros();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.company_tax_codes
                        (id, company_id, code, name, scope, rate, account_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, id, companyId, code, name, scope, rate, request.accountId());
        } catch (DuplicateKeyException duplicate) {
            throw new TaxConflictException("A tax code with this code and scope already exists.");
        }
        writeAudit(companyId, user.getId(), "tax.code.created", Map.of(
                "taxCodeId", id, "code", code, "scope", scope, "rate", rate
        ));
        return taxCodes(sessionToken, companyId).stream()
                .filter(taxCode -> taxCode.id().equals(id))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Created tax code was not returned."));
    }

    @Transactional
    public TaxCodeSummary updateTaxCode(
            String sessionToken, String companyId, String taxCodeId, UpdateTaxCodeRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String scope = jdbc.query("""
                SELECT scope FROM charvix_one.company_tax_codes WHERE id = ? AND company_id = ?
                """, result -> result.next() ? result.getString("scope") : null, taxCodeId, companyId);
        if (scope == null) throw new TaxNotFoundException("Tax code not found.");
        String expectedAccountType = scope.equals("SALES") ? "LIABILITY" : "ASSET";
        Integer validAccount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = ? AND is_active = TRUE
                  AND (? <> 'PURCHASE' OR is_cash_bank = FALSE)
                """, Integer.class, request.accountId(), companyId, expectedAccountType, scope);
        if (validAccount == null || validAccount == 0) {
            throw new TaxConflictException(scope.equals("SALES")
                    ? "Choose an active liability account for sales tax."
                    : "Choose an active non-cash asset account for purchase tax.");
        }
        jdbc.update("""
                UPDATE charvix_one.company_tax_codes
                SET name = ?, rate = ?, account_id = ?, is_active = ?
                WHERE id = ? AND company_id = ?
                """,
                request.name().trim(), request.rate().stripTrailingZeros(), request.accountId(),
                request.active(), taxCodeId, companyId
        );
        writeAudit(companyId, user.getId(), "tax.code.updated", Map.of(
                "taxCodeId", taxCodeId, "rate", request.rate(), "active", request.active()
        ));
        return taxCodes(sessionToken, companyId).stream()
                .filter(taxCode -> taxCode.id().equals(taxCodeId))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Updated tax code was not returned."));
    }

    @Transactional(readOnly = true)
    public List<TaxRegisterRow> taxRegister(
            String sessionToken, String companyId, String scope, LocalDate from, LocalDate to
    ) {
        requireMembership(sessionToken, companyId);
        String normalizedScope = scope == null ? "" : scope.trim().toUpperCase();
        if (!normalizedScope.equals("SALES") && !normalizedScope.equals("PURCHASE")) {
            throw new TaxConflictException("Tax register scope must be SALES or PURCHASE.");
        }
        if (from == null || to == null || from.isAfter(to)) {
            throw new TaxConflictException("Choose a valid tax register date range.");
        }
        String sql = normalizedScope.equals("SALES") ? """
                SELECT i.issue_date AS transaction_date, 'Invoice' AS document_type,
                       i.invoice_number AS document_number, c.name AS counterparty,
                       COALESCE(t.code, 'TAX') AS tax_code, l.description,
                       l.line_total AS taxable_amount, l.tax_amount
                FROM charvix_one.sales_invoices i
                JOIN charvix_one.customers c ON c.id = i.customer_id AND c.company_id = i.company_id
                JOIN charvix_one.sales_invoice_lines l ON l.invoice_id = i.id AND l.company_id = i.company_id
                LEFT JOIN charvix_one.company_tax_codes t
                  ON t.id = l.tax_code_id AND t.company_id = l.company_id
                WHERE i.company_id = ? AND i.issue_date BETWEEN ? AND ? AND l.tax_amount > 0
                UNION ALL
                SELECT n.issued_on, 'Credit note', n.credit_note_number, c.name, 'CREDIT',
                       n.reason, -(n.amount - n.tax_total), -n.tax_total
                FROM charvix_one.sales_credit_notes n
                JOIN charvix_one.sales_invoices i ON i.id = n.invoice_id AND i.company_id = n.company_id
                JOIN charvix_one.customers c ON c.id = i.customer_id AND c.company_id = i.company_id
                WHERE n.company_id = ? AND n.issued_on BETWEEN ? AND ? AND n.tax_total > 0
                ORDER BY transaction_date, document_number
                """ : """
                SELECT b.issue_date AS transaction_date, 'Bill' AS document_type,
                       b.bill_number AS document_number, s.name AS counterparty,
                       COALESCE(t.code, 'TAX') AS tax_code, l.description,
                       l.line_total AS taxable_amount, l.tax_amount
                FROM charvix_one.purchase_bills b
                JOIN charvix_one.suppliers s ON s.id = b.supplier_id AND s.company_id = b.company_id
                JOIN charvix_one.purchase_bill_lines l ON l.bill_id = b.id AND l.company_id = b.company_id
                LEFT JOIN charvix_one.company_tax_codes t
                  ON t.id = l.tax_code_id AND t.company_id = l.company_id
                WHERE b.company_id = ? AND b.issue_date BETWEEN ? AND ? AND l.tax_amount > 0
                UNION ALL
                SELECT r.returned_on, 'Return', r.return_number, s.name, 'RETURN',
                       r.reason, -(r.amount - r.tax_total), -r.tax_total
                FROM charvix_one.purchase_returns r
                JOIN charvix_one.purchase_bills b ON b.id = r.bill_id AND b.company_id = r.company_id
                JOIN charvix_one.suppliers s ON s.id = b.supplier_id AND s.company_id = b.company_id
                WHERE r.company_id = ? AND r.returned_on BETWEEN ? AND ? AND r.tax_total > 0
                ORDER BY transaction_date, document_number
                """;
        return jdbc.query(sql, (result, row) -> new TaxRegisterRow(
                        result.getObject("transaction_date", LocalDate.class),
                        result.getString("document_type"), result.getString("document_number"),
                        result.getString("counterparty"), result.getString("tax_code"),
                        result.getString("description"), result.getBigDecimal("taxable_amount"),
                        result.getBigDecimal("tax_amount")),
                companyId, from, to, companyId, from, to);
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(TaxService::unauthenticated);
        Integer membership = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (membership == null || membership == 0) throw new TaxAccessDeniedException();
        return user;
    }

    private void writeAudit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record tax audit details", impossible);
        }
    }

    private static TaxUnauthenticatedException unauthenticated() {
        return new TaxUnauthenticatedException();
    }

    public record CreateTaxCodeRequest(String code, String name, String scope, BigDecimal rate, String accountId) {}
    public record UpdateTaxCodeRequest(String name, BigDecimal rate, String accountId, boolean active) {}
    public record TaxCodeSummary(
            String id, String code, String name, String scope, BigDecimal rate, String accountId,
            String accountCode, String accountName, boolean active
    ) {}
    public record TaxRegisterRow(
            LocalDate transactionDate, String documentType, String documentNumber, String counterparty,
            String taxCode, String description, BigDecimal taxableAmount, BigDecimal taxAmount
    ) {}
    public static class TaxUnauthenticatedException extends RuntimeException {}
    public static class TaxAccessDeniedException extends RuntimeException {}
    public static class TaxConflictException extends RuntimeException {
        public TaxConflictException(String message) { super(message); }
    }
    public static class TaxNotFoundException extends RuntimeException {
        public TaxNotFoundException(String message) { super(message); }
    }
}
