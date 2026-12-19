package com.charvix.service.banking;

import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class BankingService {
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public BankingService(JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<BankAccountSummary> bankAccounts(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT b.id, b.account_id, a.code, a.name AS account_name, b.display_name,
                       b.account_last_four, b.is_active,
                       COUNT(s.id) AS statement_count,
                       COUNT(s.journal_line_id) AS reconciled_count
                FROM charvix_one.bank_accounts b
                JOIN charvix_one.accounts a ON a.id = b.account_id AND a.company_id = b.company_id
                LEFT JOIN charvix_one.bank_statement_lines s
                  ON s.bank_account_id = b.id AND s.company_id = b.company_id
                WHERE b.company_id = ?
                GROUP BY b.id, a.code, a.name
                ORDER BY b.display_name, b.id
                """,
                (result, row) -> new BankAccountSummary(
                        result.getString("id"), result.getString("account_id"), result.getString("code"),
                        result.getString("account_name"), result.getString("display_name"),
                        result.getString("account_last_four"), result.getBoolean("is_active"),
                        result.getInt("statement_count"), result.getInt("reconciled_count")
                ),
                companyId
        );
    }

    @Transactional
    public BankAccountSummary createBankAccount(
            String sessionToken, String companyId, CreateBankAccountRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        Integer validAccount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = 'ASSET'
                  AND is_cash_bank = TRUE AND is_active = TRUE
                """, Integer.class, request.accountId(), companyId);
        if (validAccount == null || validAccount == 0) {
            throw new BankingConflictException("Choose an active cash or bank account from this company's chart.");
        }
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.bank_accounts
                    (id, company_id, account_id, display_name, account_last_four)
                VALUES (?, ?, ?, ?, ?)
                """,
                id, companyId, request.accountId(), request.displayName().trim(), request.accountLastFour()
        );
        writeAudit(companyId, user.getId(), "banking.account.created", Map.of(
                "bankAccountId", id, "accountId", request.accountId(), "displayName", request.displayName().trim()
        ));
        return bankAccounts(sessionToken, companyId).stream()
                .filter(account -> account.id().equals(id))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Created bank account was not returned."));
    }

    @Transactional(readOnly = true)
    public List<StatementLineSummary> statementLines(String sessionToken, String companyId, String bankAccountId) {
        requireBankAccount(sessionToken, companyId, bankAccountId);
        return jdbc.query("""
                SELECT s.id, s.transaction_date, s.description, s.reference, s.amount,
                       s.journal_line_id, j.reference AS journal_reference, j.description AS journal_description
                FROM charvix_one.bank_statement_lines s
                LEFT JOIN charvix_one.journal_lines l ON l.id = s.journal_line_id AND l.company_id = s.company_id
                LEFT JOIN charvix_one.journal_entries j ON j.id = l.journal_entry_id AND j.company_id = l.company_id
                WHERE s.company_id = ? AND s.bank_account_id = ?
                ORDER BY s.transaction_date DESC, s.created_at DESC
                """,
                (result, row) -> new StatementLineSummary(
                        result.getString("id"), result.getObject("transaction_date", LocalDate.class),
                        result.getString("description"), result.getString("reference"),
                        result.getBigDecimal("amount"), result.getString("journal_line_id") != null,
                        result.getString("journal_reference"), result.getString("journal_description")
                ),
                companyId, bankAccountId
        );
    }

    @Transactional(readOnly = true)
    public List<BookTransactionSummary> unmatchedBookTransactions(
            String sessionToken, String companyId, String bankAccountId
    ) {
        String accountId = requireBankAccount(sessionToken, companyId, bankAccountId).accountId();
        return jdbc.query("""
                SELECT l.id AS journal_line_id, j.id AS journal_id, j.entry_date, j.reference,
                       j.description, l.debit - l.credit AS amount
                FROM charvix_one.journal_lines l
                JOIN charvix_one.journal_entries j
                  ON j.id = l.journal_entry_id AND j.company_id = l.company_id
                WHERE l.company_id = ? AND l.account_id = ? AND j.status = 'POSTED'
                  AND l.debit <> l.credit
                  AND NOT EXISTS (
                      SELECT 1 FROM charvix_one.bank_statement_lines s
                      WHERE s.company_id = l.company_id AND s.journal_line_id = l.id
                  )
                ORDER BY j.entry_date DESC, j.reference DESC, l.id
                """,
                (result, row) -> new BookTransactionSummary(
                        result.getString("journal_line_id"), result.getString("journal_id"),
                        result.getObject("entry_date", LocalDate.class), result.getString("reference"),
                        result.getString("description"), result.getBigDecimal("amount")
                ),
                companyId, accountId
        );
    }

    @Transactional
    public StatementLineSummary createStatementLine(
            String sessionToken, String companyId, String bankAccountId, CreateStatementLineRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        requireBankAccount(sessionToken, companyId, bankAccountId);
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() == 0) throw new BankingConflictException("Statement amount cannot be zero.");
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.bank_statement_lines
                    (id, company_id, bank_account_id, transaction_date, description, reference, amount, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                id, companyId, bankAccountId, request.transactionDate(), request.description().trim(),
                blankToNull(request.reference()), amount, user.getId()
        );
        writeAudit(companyId, user.getId(), "banking.statement-line.created", Map.of(
                "statementLineId", id, "bankAccountId", bankAccountId, "amount", amount
        ));
        return statementLines(sessionToken, companyId, bankAccountId).stream()
                .filter(line -> line.id().equals(id))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Created statement line was not returned."));
    }

    @Transactional
    public StatementImportSummary importStatementCsv(
            String sessionToken, String companyId, String bankAccountId, String fileName, String csv
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        requireBankAccount(sessionToken, companyId, bankAccountId);
        if (csv == null || csv.isBlank() || csv.length() > 1_000_000) {
            throw new BankingConflictException("Choose a non-empty CSV file smaller than 1 MB.");
        }
        List<ImportedStatementRow> rows = parseStatementCsv(csv);
        String normalizedName = fileName == null ? "statement.csv"
                : fileName.replaceAll("[\\p{Cntrl}]", "").trim();
        if (normalizedName.isBlank()) normalizedName = "statement.csv";
        if (normalizedName.length() > 255) normalizedName = normalizedName.substring(0, 255);
        String fingerprint = sha256(csv);
        String importId = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.bank_statement_imports
                        (id, company_id, bank_account_id, file_sha256, file_name, imported_line_count, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, importId, companyId, bankAccountId, fingerprint, normalizedName, rows.size(), user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new BankingConflictException("This exact statement file has already been imported for this account.");
        }
        for (ImportedStatementRow row : rows) {
            jdbc.update("""
                    INSERT INTO charvix_one.bank_statement_lines
                        (id, company_id, bank_account_id, transaction_date, description, reference, amount, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(), companyId, bankAccountId, row.transactionDate(),
                    row.description(), row.reference(), row.amount(), user.getId()
            );
        }
        writeAudit(companyId, user.getId(), "banking.statement.imported", Map.of(
                "importId", importId, "bankAccountId", bankAccountId,
                "fileName", normalizedName, "lineCount", rows.size()
        ));
        return new StatementImportSummary(importId, normalizedName, rows.size());
    }

    @Transactional
    public StatementLineSummary matchStatementLine(
            String sessionToken, String companyId, String statementLineId, String journalLineId
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        StatementLineForMatch statement = jdbc.query("""
                SELECT s.id, s.bank_account_id, s.amount, s.journal_line_id, b.account_id
                FROM charvix_one.bank_statement_lines s
                JOIN charvix_one.bank_accounts b ON b.id = s.bank_account_id AND b.company_id = s.company_id
                WHERE s.id = ? AND s.company_id = ?
                FOR UPDATE
                """,
                result -> result.next()
                        ? new StatementLineForMatch(
                                result.getString("id"), result.getString("bank_account_id"),
                                result.getBigDecimal("amount"), result.getString("journal_line_id"),
                                result.getString("account_id"))
                        : null,
                statementLineId, companyId
        );
        if (statement == null) throw new BankingNotFoundException("Statement line not found.");
        if (statement.journalLineId() != null) {
            throw new BankingConflictException("This statement line has already been reconciled.");
        }
        BigDecimal bookAmount = jdbc.query("""
                SELECT l.debit - l.credit
                FROM charvix_one.journal_lines l
                JOIN charvix_one.journal_entries j
                  ON j.id = l.journal_entry_id AND j.company_id = l.company_id
                WHERE l.id = ? AND l.company_id = ? AND l.account_id = ? AND j.status = 'POSTED'
                  AND NOT EXISTS (
                      SELECT 1 FROM charvix_one.bank_statement_lines s
                      WHERE s.company_id = l.company_id AND s.journal_line_id = l.id
                  )
                """,
                result -> result.next() ? result.getBigDecimal(1) : null,
                journalLineId, companyId, statement.accountId()
        );
        if (bookAmount == null) {
            throw new BankingConflictException(
                    "Choose an unreconciled posted book transaction from this bank account."
            );
        }
        if (bookAmount.compareTo(statement.amount()) != 0) {
            throw new BankingConflictException("Statement and book transaction amounts must match exactly.");
        }
        jdbc.update("""
                UPDATE charvix_one.bank_statement_lines
                SET journal_line_id = ?
                WHERE id = ? AND company_id = ? AND journal_line_id IS NULL
                """, journalLineId, statementLineId, companyId);
        writeAudit(companyId, user.getId(), "banking.statement-line.reconciled", Map.of(
                "statementLineId", statementLineId, "journalLineId", journalLineId
        ));
        return statementLines(sessionToken, companyId, statement.bankAccountId()).stream()
                .filter(line -> line.id().equals(statementLineId))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Reconciled statement line was not returned."));
    }

    private BankAccountForMatch requireBankAccount(String sessionToken, String companyId, String bankAccountId) {
        requireMembership(sessionToken, companyId);
        BankAccountForMatch account = jdbc.query("""
                SELECT id, account_id FROM charvix_one.bank_accounts
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                """,
                result -> result.next()
                        ? new BankAccountForMatch(result.getString("id"), result.getString("account_id"))
                        : null,
                bankAccountId, companyId
        );
        if (account == null) throw new BankingNotFoundException("Active bank account not found.");
        return account;
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(BankingService::unauthenticated);
        Integer membership = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (membership == null || membership == 0) throw new BankingAccessDeniedException();
        return user;
    }

    private void writeAudit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record banking audit details", impossible);
        }
    }

    private List<ImportedStatementRow> parseStatementCsv(String csv) {
        List<List<String>> records = parseCsvRecords(csv);
        if (records.size() < 2) throw new BankingConflictException("CSV must contain a header and at least one transaction.");
        List<String> header = records.getFirst().stream()
                .map(value -> value.trim().replace("\uFEFF", "").toLowerCase())
                .toList();
        int dateIndex = header.indexOf("transaction_date");
        if (dateIndex < 0) dateIndex = header.indexOf("date");
        int descriptionIndex = header.indexOf("description");
        int amountIndex = header.indexOf("amount");
        int referenceIndex = header.indexOf("reference");
        if (dateIndex < 0 || descriptionIndex < 0 || amountIndex < 0
                || header.stream().distinct().count() != header.size()) {
            throw new BankingConflictException(
                    "CSV headers must include unique date, description, and amount columns; reference is optional."
            );
        }
        List<ImportedStatementRow> transactions = new ArrayList<>();
        for (int recordIndex = 1; recordIndex < records.size(); recordIndex++) {
            List<String> record = records.get(recordIndex);
            if (record.size() != header.size()) {
                throw new BankingConflictException("CSV row " + (recordIndex + 1) + " has the wrong number of columns.");
            }
            String description = record.get(descriptionIndex).trim();
            String reference = referenceIndex < 0 ? null : blankToNull(record.get(referenceIndex));
            if (description.isBlank() || description.length() > 240
                    || (reference != null && reference.length() > 80)) {
                throw new BankingConflictException("CSV row " + (recordIndex + 1) + " has invalid text values.");
            }
            try {
                LocalDate date = LocalDate.parse(record.get(dateIndex).trim());
                BigDecimal amount = new BigDecimal(record.get(amountIndex).trim())
                        .setScale(2, RoundingMode.UNNECESSARY);
                if (amount.signum() == 0 || amount.abs().compareTo(new BigDecimal("99999999999999999.99")) > 0) {
                    throw new BankingConflictException("CSV row " + (recordIndex + 1) + " has an invalid amount.");
                }
                transactions.add(new ImportedStatementRow(date, description, reference, amount));
            } catch (DateTimeParseException | NumberFormatException | ArithmeticException invalidValue) {
                throw new BankingConflictException("CSV row " + (recordIndex + 1) + " has an invalid date or amount.");
            }
        }
        if (transactions.size() > 5000) {
            throw new BankingConflictException("A statement import can contain at most 5,000 transactions.");
        }
        return transactions;
    }

    private List<List<String>> parseCsvRecords(String csv) {
        List<List<String>> records = new ArrayList<>();
        List<String> record = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        for (int index = 0; index < csv.length(); index++) {
            char current = csv.charAt(index);
            if (quoted) {
                if (current == '"' && index + 1 < csv.length() && csv.charAt(index + 1) == '"') {
                    field.append('"');
                    index++;
                } else if (current == '"') {
                    quoted = false;
                } else {
                    field.append(current);
                }
            } else if (current == '"') {
                if (!field.isEmpty()) throw new BankingConflictException("CSV contains an invalid quote.");
                quoted = true;
            } else if (current == ',') {
                record.add(field.toString());
                field.setLength(0);
            } else if (current == '\n') {
                appendCsvRecord(records, record, field);
            } else if (current != '\r') {
                field.append(current);
            }
        }
        if (quoted) throw new BankingConflictException("CSV contains an unclosed quoted field.");
        if (!field.isEmpty() || !record.isEmpty()) appendCsvRecord(records, record, field);
        return records.stream().filter(row -> row.stream().anyMatch(value -> !value.isBlank())).toList();
    }

    private void appendCsvRecord(List<List<String>> records, List<String> record, StringBuilder field) {
        record.add(field.toString());
        records.add(List.copyOf(record));
        record.clear();
        field.setLength(0);
    }

    private String sha256(String csv) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(csv.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is unavailable.", impossible);
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static BankingUnauthenticatedException unauthenticated() {
        return new BankingUnauthenticatedException();
    }

    private record BankAccountForMatch(String id, String accountId) {}
    private record StatementLineForMatch(
            String id, String bankAccountId, BigDecimal amount, String journalLineId, String accountId
    ) {}
    private record ImportedStatementRow(LocalDate transactionDate, String description, String reference, BigDecimal amount) {}

    public record CreateBankAccountRequest(String accountId, String displayName, String accountLastFour) {}
    public record CreateStatementLineRequest(
            LocalDate transactionDate, String description, String reference, BigDecimal amount
    ) {}
    public record BankAccountSummary(
            String id, String accountId, String accountCode, String accountName, String displayName,
            String accountLastFour, boolean active, int statementLineCount, int reconciledCount
    ) {}
    public record StatementLineSummary(
            String id, LocalDate transactionDate, String description, String reference, BigDecimal amount,
            boolean reconciled, String journalReference, String journalDescription
    ) {}
    public record BookTransactionSummary(
            String journalLineId, String journalId, LocalDate entryDate, String reference,
            String description, BigDecimal amount
    ) {}
    public record StatementImportSummary(String id, String fileName, int importedLineCount) {}

    public static class BankingUnauthenticatedException extends RuntimeException {}
    public static class BankingAccessDeniedException extends RuntimeException {}
    public static class BankingConflictException extends RuntimeException {
        public BankingConflictException(String message) { super(message); }
    }
    public static class BankingNotFoundException extends RuntimeException {
        public BankingNotFoundException(String message) { super(message); }
    }
}
