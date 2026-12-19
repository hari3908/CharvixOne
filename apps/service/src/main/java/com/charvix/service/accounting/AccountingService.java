package com.charvix.service.accounting;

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
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

@Service
public class AccountingService {
    private static final List<DefaultAccount> DEFAULT_ACCOUNTS = List.of(
            new DefaultAccount("1000", "Cash on hand", "ASSET", true),
            new DefaultAccount("1010", "Business bank", "ASSET", true),
            new DefaultAccount("1100", "Accounts receivable", "ASSET", false),
            new DefaultAccount("1200", "Inventory", "ASSET", false),
            new DefaultAccount("1500", "Equipment", "ASSET", false),
            new DefaultAccount("1590", "Accumulated depreciation", "ASSET", false),
            new DefaultAccount("2000", "Accounts payable", "LIABILITY", false),
            new DefaultAccount("2100", "Tax payable", "LIABILITY", false),
            new DefaultAccount("2200", "Business loans", "LIABILITY", false),
            new DefaultAccount("2300", "Wages payable", "LIABILITY", false),
            new DefaultAccount("2310", "Payroll deductions payable", "LIABILITY", false),
            new DefaultAccount("3000", "Owner's equity", "EQUITY", false),
            new DefaultAccount("3100", "Retained earnings", "EQUITY", false),
            new DefaultAccount("4000", "Sales revenue", "REVENUE", false),
            new DefaultAccount("4100", "Service revenue", "REVENUE", false),
            new DefaultAccount("5000", "Cost of goods sold", "EXPENSE", false),
            new DefaultAccount("6000", "Rent expense", "EXPENSE", false),
            new DefaultAccount("6100", "Wages expense", "EXPENSE", false),
            new DefaultAccount("6200", "Utilities expense", "EXPENSE", false),
            new DefaultAccount("6300", "Office expense", "EXPENSE", false),
            new DefaultAccount("6310", "Depreciation expense", "EXPENSE", false),
            new DefaultAccount("6400", "Bank fees", "EXPENSE", false)
    );

    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public AccountingService(JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public void initializeChart(String companyId, String userId) {
        jdbc.queryForObject("SELECT id FROM charvix_one.companies WHERE id = ? FOR UPDATE", String.class, companyId);
        Integer accountCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM charvix_one.accounts WHERE company_id = ?",
                Integer.class,
                companyId
        );
        if (accountCount != null && accountCount > 0) return;

        for (DefaultAccount account : DEFAULT_ACCOUNTS) {
            jdbc.update("""
                    INSERT INTO charvix_one.accounts
                        (id, company_id, code, name, account_type, normal_balance, is_cash_bank, is_system)
                    VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)
                    """,
                    UUID.randomUUID().toString(),
                    companyId,
                    account.code(),
                    account.name(),
                    account.type(),
                    normalBalance(account.type()),
                    account.cashBank()
            );
        }
        writeAudit(companyId, userId, "accounting.chart.initialized", Map.of("accountCount", DEFAULT_ACCOUNTS.size()));
    }

    @Transactional
    public List<AccountSummary> initializeChartForSession(String sessionToken, String companyId) {
        AuthUser user = requireMembership(sessionToken, companyId);
        initializeChart(companyId, user.getId());
        return listAccounts(sessionToken, companyId);
    }

    @Transactional(readOnly = true)
    public List<AccountSummary> listAccounts(String sessionToken, String companyId) {
        AuthUser user = requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT id, code, name, account_type, normal_balance, is_cash_bank, is_system, is_active
                FROM charvix_one.accounts
                WHERE company_id = ?
                ORDER BY code
                """,
                (result, row) -> new AccountSummary(
                        result.getString("id"),
                        result.getString("code"),
                        result.getString("name"),
                        result.getString("account_type"),
                        result.getString("normal_balance"),
                        result.getBoolean("is_cash_bank"),
                        result.getBoolean("is_system"),
                        result.getBoolean("is_active")
                ),
                companyId
        );
    }

    @Transactional
    public AccountSummary createAccount(String sessionToken, String companyId, CreateAccountRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String type = request.accountType().toUpperCase();
        String balance = normalBalance(type);
        if (Boolean.TRUE.equals(request.isCashBank()) && !type.equals("ASSET")) {
            throw new AccountingConflictException("Cash and bank accounts must use the asset account type.");
        }
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.accounts
                        (id, company_id, code, name, account_type, normal_balance, is_cash_bank)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    id, companyId, request.code().trim(), request.name().trim(), type, balance,
                    request.isCashBank() != null && request.isCashBank()
            );
        } catch (DuplicateKeyException duplicate) {
            throw new AccountingConflictException("An account with that code already exists.");
        }
        writeAudit(companyId, user.getId(), "account.created", Map.of("accountId", id, "code", request.code().trim()));
        return new AccountSummary(
                id, request.code().trim(), request.name().trim(), type, balance,
                request.isCashBank() != null && request.isCashBank(), false, true
        );
    }

    @Transactional
    public JournalSummary postJournal(String sessionToken, String companyId, CreateJournalRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        if (request.entryDate().isBefore(year.startsOn()) || request.entryDate().isAfter(year.endsOn())) {
            throw new AccountingConflictException("Entry date must fall within the active financial year.");
        }
        String reference = request.reference().trim();
        if (reference.isEmpty()) throw new AccountingConflictException("Reference is required.");
        if (request.lines().size() < 2) throw new AccountingConflictException("A journal needs at least two lines.");

        BigDecimal debitTotal = BigDecimal.ZERO;
        BigDecimal creditTotal = BigDecimal.ZERO;
        for (CreateJournalLine line : request.lines()) {
            BigDecimal debit = amount(line.debit());
            BigDecimal credit = amount(line.credit());
            if (debit.signum() < 0 || credit.signum() < 0 ||
                    (debit.signum() > 0) == (credit.signum() > 0)) {
                throw new AccountingConflictException("Each journal line must have either a debit or a credit amount.");
            }
            debitTotal = debitTotal.add(debit);
            creditTotal = creditTotal.add(credit);
            Integer activeAccount = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM charvix_one.accounts
                    WHERE id = ? AND company_id = ? AND is_active = TRUE
                    """, Integer.class, line.accountId(), companyId);
            if (activeAccount == null || activeAccount != 1) {
                throw new AccountingConflictException("Select active accounts from this company for every journal line.");
            }
            if (line.costCentreId() != null && !line.costCentreId().isBlank()) {
                Integer activeCostCentre = jdbc.queryForObject("""
                        SELECT COUNT(*) FROM charvix_one.cost_centres
                        WHERE id = ? AND company_id = ? AND is_active = TRUE
                        """, Integer.class, line.costCentreId(), companyId);
                if (activeCostCentre == null || activeCostCentre != 1) {
                    throw new AccountingConflictException("Choose an active cost centre from this company.");
                }
            }
            if (line.projectId() != null && !line.projectId().isBlank()) {
                List<String> projectCostCentres = jdbc.query("""
                        SELECT cost_centre_id FROM charvix_one.projects
                        WHERE id = ? AND company_id = ? AND status = 'ACTIVE'
                        """, (result, row) -> result.getString("cost_centre_id"), line.projectId(), companyId);
                if (projectCostCentres.isEmpty()) {
                    throw new AccountingConflictException("Choose an active project from this company.");
                }
                String projectCostCentreId = projectCostCentres.getFirst();
                if (projectCostCentreId != null && line.costCentreId() != null &&
                        !line.costCentreId().isBlank() && !projectCostCentreId.equals(line.costCentreId())) {
                    throw new AccountingConflictException("The selected project belongs to a different cost centre.");
                }
            }
        }
        if (debitTotal.signum() <= 0 || debitTotal.compareTo(creditTotal) != 0) {
            throw new AccountingConflictException("Total debits must equal total credits and be greater than zero.");
        }

        String entryId = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_entries
                        (id, company_id, financial_year_id, reference, entry_date, description, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    entryId, companyId, year.id(), reference, request.entryDate(),
                    request.description().trim(), user.getId()
            );
        } catch (DuplicateKeyException duplicate) {
            throw new AccountingConflictException("That journal reference is already in use.");
        }

        for (CreateJournalLine line : request.lines()) {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_lines
                        (id, company_id, journal_entry_id, account_id, description, debit, credit, cost_centre_id, project_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(),
                    companyId,
                    entryId,
                    line.accountId(),
                    line.description() == null || line.description().isBlank() ? null : line.description().trim(),
                    amount(line.debit()),
                    amount(line.credit()),
                    line.costCentreId() == null || line.costCentreId().isBlank() ? null : line.costCentreId(),
                    line.projectId() == null || line.projectId().isBlank() ? null : line.projectId()
            );
        }
        writeAudit(companyId, user.getId(), "journal.posted", Map.of(
                "journalId", entryId,
                "reference", reference,
                "debitTotal", debitTotal
        ));
        return new JournalSummary(
                entryId, reference, request.entryDate(), request.description().trim(),
                debitTotal, request.lines().size(), "STANDARD", false, false
        );
    }

    @Transactional(readOnly = true)
    public List<JournalSummary> listJournals(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT e.id, e.reference, e.entry_date, e.description,
                       e.entry_kind,
                       EXISTS (SELECT 1 FROM charvix_one.journal_entries r WHERE r.reversal_of_id = e.id) AS reversed,
                       e.reversal_of_id IS NOT NULL AS reversal,
                       COALESCE(SUM(l.debit), 0) AS debit_total, COUNT(l.id) AS line_count
                FROM charvix_one.journal_entries e
                JOIN charvix_one.journal_lines l ON l.journal_entry_id = e.id
                WHERE e.company_id = ? AND e.status = 'POSTED'
                GROUP BY e.id, e.reference, e.entry_date, e.description, e.entry_kind, e.reversal_of_id
                ORDER BY e.entry_date DESC, e.created_at DESC
                LIMIT 100
                """,
                (result, row) -> new JournalSummary(
                        result.getString("id"),
                        result.getString("reference"),
                        result.getObject("entry_date", LocalDate.class),
                        result.getString("description"),
                        result.getBigDecimal("debit_total"),
                        result.getInt("line_count"),
                        result.getString("entry_kind"),
                        result.getBoolean("reversed"),
                        result.getBoolean("reversal")
                ),
                companyId
        );
    }

    @Transactional(readOnly = true)
    public List<TrialBalanceRow> trialBalance(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        FinancialYear year = activeYear(companyId);
        return jdbc.query("""
                SELECT a.id, a.code, a.name, a.account_type, a.normal_balance, a.is_cash_bank,
                       COALESCE(SUM(CASE WHEN e.id IS NOT NULL THEN l.debit ELSE 0 END), 0) AS debit_total,
                       COALESCE(SUM(CASE WHEN e.id IS NOT NULL THEN l.credit ELSE 0 END), 0) AS credit_total
                FROM charvix_one.accounts a
                LEFT JOIN charvix_one.journal_lines l
                  ON l.account_id = a.id AND l.company_id = a.company_id
                LEFT JOIN charvix_one.journal_entries e
                  ON e.id = l.journal_entry_id AND e.company_id = l.company_id
                 AND e.status = 'POSTED' AND e.entry_date <= ?
                 AND (a.account_type IN ('ASSET', 'LIABILITY', 'EQUITY') OR e.entry_date >= ?)
                WHERE a.company_id = ? AND a.is_active = TRUE
                GROUP BY a.id, a.code, a.name, a.account_type, a.normal_balance, a.is_cash_bank
                ORDER BY a.code
                """,
                (result, row) -> {
                    BigDecimal debits = result.getBigDecimal("debit_total");
                    BigDecimal credits = result.getBigDecimal("credit_total");
                    BigDecimal signedBalance = debits.subtract(credits);
                    return new TrialBalanceRow(
                            result.getString("id"),
                            result.getString("code"),
                            result.getString("name"),
                            result.getString("account_type"),
                            result.getString("normal_balance"),
                            result.getBoolean("is_cash_bank"),
                            debits,
                            credits,
                            signedBalance
                    );
                },
                year.endsOn(), year.startsOn(), companyId
        );
    }

    @Transactional(readOnly = true)
    public FinancialYearSummary financialYear(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        FinancialYear year = activeYear(companyId);
        return new FinancialYearSummary(year.id(), year.name(), year.startsOn(), year.endsOn());
    }

    @Transactional
    public PeriodCloseResult closeFinancialYear(String sessionToken, String companyId) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        if (LocalDate.now().isBefore(year.endsOn())) {
            throw new AccountingConflictException("A financial year can only be closed on or after its end date.");
        }
        LocalDate nextStartsOn = year.endsOn().plusDays(1);
        LocalDate nextEndsOn = nextStartsOn.plusYears(1).minusDays(1);
        Integer overlappingYearCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.financial_years
                WHERE company_id = ? AND id <> ? AND starts_on <= ? AND ends_on >= ?
                """, Integer.class, companyId, year.id(), nextEndsOn, nextStartsOn);
        if (overlappingYearCount == null || overlappingYearCount != 0) {
            throw new AccountingConflictException("A future or overlapping financial year prevents closing this period.");
        }

        List<PeriodTotals> totals = jdbc.query("""
                SELECT COALESCE(SUM(l.debit), 0) AS debits, COALESCE(SUM(l.credit), 0) AS credits
                FROM charvix_one.journal_entries e
                JOIN charvix_one.journal_lines l ON l.journal_entry_id = e.id AND l.company_id = e.company_id
                WHERE e.company_id = ? AND e.financial_year_id = ? AND e.status = 'POSTED'
                """,
                (result, row) -> new PeriodTotals(result.getBigDecimal("debits"), result.getBigDecimal("credits")),
                companyId, year.id()
        );
        PeriodTotals periodTotals = totals.getFirst();
        if (periodTotals.debits().compareTo(periodTotals.credits()) != 0) {
            throw new AccountingConflictException("This financial year cannot close because its posted journals are out of balance.");
        }

        List<TrialBalanceRow> balances = trialBalance(sessionToken, companyId);
        List<CreateJournalLine> closingLines = new ArrayList<>();
        BigDecimal closingDebits = BigDecimal.ZERO;
        BigDecimal closingCredits = BigDecimal.ZERO;
        for (TrialBalanceRow row : balances) {
            if (!row.accountType().equals("REVENUE") && !row.accountType().equals("EXPENSE")) continue;
            BigDecimal balance = row.balance();
            if (balance.signum() > 0) {
                closingLines.add(new CreateJournalLine(row.accountId(), "Year-end close", BigDecimal.ZERO, balance));
                closingCredits = closingCredits.add(balance);
            } else if (balance.signum() < 0) {
                BigDecimal debit = balance.negate();
                closingLines.add(new CreateJournalLine(row.accountId(), "Year-end close", debit, BigDecimal.ZERO));
                closingDebits = closingDebits.add(debit);
            }
        }

        BigDecimal retainedEarningsTransfer = closingDebits.subtract(closingCredits);
        if (retainedEarningsTransfer.signum() != 0) {
            String retainedEarningsId = jdbc.query("""
                    SELECT id FROM charvix_one.accounts
                    WHERE company_id = ? AND code = '3100' AND account_type = 'EQUITY' AND is_active = TRUE
                    """,
                    result -> result.next() ? result.getString(1) : null,
                    companyId
            );
            if (retainedEarningsId == null) {
                throw new AccountingConflictException("An active retained earnings account (code 3100) is required to close this financial year.");
            }
            if (retainedEarningsTransfer.signum() > 0) {
                closingLines.add(new CreateJournalLine(
                        retainedEarningsId, "Year-end earnings transfer", BigDecimal.ZERO, retainedEarningsTransfer
                ));
            } else {
                closingLines.add(new CreateJournalLine(
                        retainedEarningsId, "Year-end earnings transfer", retainedEarningsTransfer.negate(), BigDecimal.ZERO
                ));
            }
        }

        String closeReference = "YEAR-CLOSE-" + year.endsOn().toString().replace("-", "");
        if (!closingLines.isEmpty()) {
            String closingEntryId = UUID.randomUUID().toString();
            try {
                jdbc.update("""
                        INSERT INTO charvix_one.journal_entries
                            (id, company_id, financial_year_id, reference, entry_date, description, created_by, entry_kind)
                        VALUES (?, ?, ?, ?, ?, ?, ?, 'YEAR_CLOSE')
                        """,
                        closingEntryId, companyId, year.id(), closeReference, year.endsOn(),
                        "Year-end transfer of revenue and expenses to retained earnings", user.getId()
                );
            } catch (DuplicateKeyException duplicate) {
                throw new AccountingConflictException("A year-close journal already exists for this financial year.");
            }
            for (CreateJournalLine line : closingLines) {
                jdbc.update("""
                        INSERT INTO charvix_one.journal_lines
                            (id, company_id, journal_entry_id, account_id, description, debit, credit)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        UUID.randomUUID().toString(), companyId, closingEntryId, line.accountId(),
                        line.description(), line.debit(), line.credit()
                );
            }
            writeAudit(companyId, user.getId(), "financial-year.earnings-closed", Map.of(
                    "financialYearId", year.id(),
                    "journalId", closingEntryId,
                    "reference", closeReference,
                    "retainedEarningsTransfer", retainedEarningsTransfer
            ));
        }

        jdbc.update("""
                UPDATE charvix_one.financial_years
                SET status = 'closed', closed_at = now(), closed_by = ?
                WHERE id = ? AND company_id = ? AND status = 'active'
                """, user.getId(), year.id(), companyId);

        String nextYearId = UUID.randomUUID().toString();
        String nextYearName = financialYearName(nextStartsOn, nextEndsOn);
        jdbc.update("""
                INSERT INTO charvix_one.financial_years (id, company_id, name, starts_on, ends_on, status)
                VALUES (?, ?, ?, ?, ?, 'active')
                """, nextYearId, companyId, nextYearName, nextStartsOn, nextEndsOn);
        writeAudit(companyId, user.getId(), "financial-year.closed", Map.of(
                "financialYearId", year.id(),
                "nextFinancialYearId", nextYearId,
                "closingReference", closingLines.isEmpty() ? "" : closeReference
        ));
        return new PeriodCloseResult(
                year.id(), year.name(), year.startsOn(), year.endsOn(), retainedEarningsTransfer,
                nextYearId, nextYearName, nextStartsOn, nextEndsOn
        );
    }

    @Transactional
    public JournalSummary reverseJournal(
            String sessionToken,
            String companyId,
            String journalId,
            ReverseJournalRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        if (request.reversalDate().isBefore(year.startsOn()) || request.reversalDate().isAfter(year.endsOn())) {
            throw new AccountingConflictException("Reversal date must fall within the active financial year.");
        }
        List<JournalSource> sources = jdbc.query("""
                SELECT id, reference, description, entry_kind, reversal_of_id
                FROM charvix_one.journal_entries
                WHERE id = ? AND company_id = ? AND status = 'POSTED'
                FOR UPDATE
                """,
                (result, row) -> new JournalSource(
                        result.getString("id"),
                        result.getString("reference"),
                        result.getString("description"),
                        result.getString("entry_kind"),
                        result.getString("reversal_of_id")
                ),
                journalId, companyId
        );
        if (sources.isEmpty()) throw new AccountingConflictException("Journal entry was not found in this company.");
        JournalSource source = sources.getFirst();
        if (!source.entryKind().equals("STANDARD") || source.reversalOfId() != null) {
            throw new AccountingConflictException("Only standard journal entries can be reversed.");
        }
        Integer salesDocumentCount = jdbc.queryForObject("""
                SELECT
                    (SELECT COUNT(*) FROM charvix_one.sales_invoices
                     WHERE journal_entry_id = ? AND company_id = ?)
                    +
                    (SELECT COUNT(*) FROM charvix_one.sales_receipts
                     WHERE journal_entry_id = ? AND company_id = ?)
                    +
                    (SELECT COUNT(*) FROM charvix_one.sales_credit_notes
                     WHERE journal_entry_id = ? AND company_id = ?)
                    +
                    (SELECT COUNT(*) FROM charvix_one.sales_refunds
                     WHERE journal_entry_id = ? AND company_id = ?)
                    +
                    (SELECT COUNT(*) FROM charvix_one.customer_advances
                     WHERE journal_entry_id = ? AND company_id = ?)
                """, Integer.class,
                source.id(), companyId, source.id(), companyId, source.id(), companyId,
                source.id(), companyId, source.id(), companyId);
        if (salesDocumentCount != null && salesDocumentCount > 0) {
            throw new AccountingConflictException(
                    "Sales document journals must be corrected through sales workflows."
            );
        }
        Integer purchaseDocumentCount = jdbc.queryForObject("""
                SELECT
                    (SELECT COUNT(*) FROM charvix_one.purchase_bills
                     WHERE journal_entry_id = ? AND company_id = ?)
                    +
                    (SELECT COUNT(*) FROM charvix_one.purchase_payments
                     WHERE journal_entry_id = ? AND company_id = ?)
                """, Integer.class, source.id(), companyId, source.id(), companyId);
        if (purchaseDocumentCount != null && purchaseDocumentCount > 0) {
            throw new AccountingConflictException(
                    "Purchase document journals must be corrected through purchase workflows."
            );
        }
        Integer alreadyReversed = jdbc.queryForObject(
                "SELECT COUNT(*) FROM charvix_one.journal_entries WHERE reversal_of_id = ?",
                Integer.class,
                source.id()
        );
        if (alreadyReversed != null && alreadyReversed > 0) {
            throw new AccountingConflictException("This journal entry has already been reversed.");
        }

        List<CreateJournalLine> sourceLines = jdbc.query("""
                SELECT account_id, description, debit, credit, cost_centre_id, project_id
                FROM charvix_one.journal_lines
                WHERE journal_entry_id = ? AND company_id = ?
                ORDER BY created_at, id
                """,
                (result, row) -> new CreateJournalLine(
                        result.getString("account_id"),
                        result.getString("description"),
                        result.getBigDecimal("credit"),
                        result.getBigDecimal("debit"),
                        result.getString("cost_centre_id"),
                        result.getString("project_id")
                ),
                source.id(), companyId
        );
        if (sourceLines.size() < 2) throw new AccountingConflictException("The source journal has no reversible lines.");

        String reversalReference = "REV-" + source.id().replace("-", "");
        String reversalId = UUID.randomUUID().toString();
        String description = truncate("Reversal of " + source.reference() + ": " + request.reason().trim(), 240);
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_entries
                        (id, company_id, financial_year_id, reference, entry_date, description,
                         created_by, entry_kind, reversal_of_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'REVERSAL', ?)
                    """,
                    reversalId, companyId, year.id(), reversalReference, request.reversalDate(),
                    description, user.getId(), source.id()
            );
        } catch (DuplicateKeyException duplicate) {
            throw new AccountingConflictException("A reversal journal already exists for this entry.");
        }
        BigDecimal total = BigDecimal.ZERO;
        for (CreateJournalLine line : sourceLines) {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_lines
                        (id, company_id, journal_entry_id, account_id, description, debit, credit, cost_centre_id, project_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(), companyId, reversalId, line.accountId(),
                    truncate(line.description() == null
                            ? "Reversal of " + source.reference()
                            : "Reversal: " + line.description(), 240),
                    line.debit(), line.credit(), line.costCentreId(), line.projectId()
            );
            total = total.add(line.debit());
        }
        writeAudit(companyId, user.getId(), "journal.reversed", Map.of(
                "journalId", source.id(),
                "reversalJournalId", reversalId,
                "reference", reversalReference,
                "reason", request.reason().trim()
        ));
        return new JournalSummary(
                reversalId, reversalReference, request.reversalDate(), description, total,
                sourceLines.size(), "REVERSAL", false, true
        );
    }

    @Transactional(readOnly = true)
    public CashFlowReport cashFlow(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        FinancialYear year = activeYear(companyId);
        BigDecimal openingCash = amount(jdbc.queryForObject("""
                SELECT COALESCE(SUM(l.debit - l.credit), 0)
                FROM charvix_one.journal_entries e
                JOIN charvix_one.journal_lines l ON l.journal_entry_id = e.id AND l.company_id = e.company_id
                JOIN charvix_one.accounts a ON a.id = l.account_id AND a.company_id = l.company_id
                WHERE e.company_id = ? AND e.status = 'POSTED' AND a.is_cash_bank = TRUE AND e.entry_date < ?
                """, BigDecimal.class, companyId, year.startsOn()));
        List<CashMovement> movements = jdbc.query("""
                SELECT e.id, e.entry_date, SUM(l.debit - l.credit) AS cash_change
                FROM charvix_one.journal_entries e
                JOIN charvix_one.journal_lines l ON l.journal_entry_id = e.id AND l.company_id = e.company_id
                JOIN charvix_one.accounts a ON a.id = l.account_id AND a.company_id = l.company_id
                WHERE e.company_id = ? AND e.status = 'POSTED' AND a.is_cash_bank = TRUE
                  AND e.entry_date BETWEEN ? AND ?
                GROUP BY e.id, e.entry_date
                ORDER BY e.entry_date, e.id
                """,
                (result, row) -> new CashMovement(
                        result.getObject("entry_date", LocalDate.class),
                        result.getBigDecimal("cash_change")
                ),
                companyId, year.startsOn(), year.endsOn()
        );

        TreeMap<YearMonth, MonthlyCashFlow> monthly = new TreeMap<>();
        for (YearMonth month = YearMonth.from(year.startsOn());
             !month.isAfter(YearMonth.from(year.endsOn()));
             month = month.plusMonths(1)) {
            monthly.put(month, new MonthlyCashFlow(BigDecimal.ZERO, BigDecimal.ZERO));
        }
        BigDecimal cashInflows = BigDecimal.ZERO;
        BigDecimal cashOutflows = BigDecimal.ZERO;
        for (CashMovement movement : movements) {
            BigDecimal change = movement.change();
            YearMonth month = YearMonth.from(movement.entryDate());
            MonthlyCashFlow existing = monthly.getOrDefault(month, new MonthlyCashFlow(BigDecimal.ZERO, BigDecimal.ZERO));
            if (change.signum() > 0) {
                cashInflows = cashInflows.add(change);
                monthly.put(month, new MonthlyCashFlow(existing.inflows().add(change), existing.outflows()));
            } else if (change.signum() < 0) {
                BigDecimal outflow = change.negate();
                cashOutflows = cashOutflows.add(outflow);
                monthly.put(month, new MonthlyCashFlow(existing.inflows(), existing.outflows().add(outflow)));
            }
        }
        BigDecimal netChange = cashInflows.subtract(cashOutflows);
        List<MonthlyCashFlowRow> monthRows = monthly.entrySet().stream()
                .map(entry -> new MonthlyCashFlowRow(
                        entry.getKey().toString(),
                        entry.getValue().inflows(),
                        entry.getValue().outflows(),
                        entry.getValue().inflows().subtract(entry.getValue().outflows())
                ))
                .toList();
        return new CashFlowReport(
                year.startsOn(), year.endsOn(), openingCash, cashInflows, cashOutflows,
                netChange, openingCash.add(netChange), monthRows
        );
    }

    @Transactional(readOnly = true)
    public ProfitAndLossReport profitAndLoss(String sessionToken, String companyId) {
        List<TrialBalanceRow> rows = trialBalance(sessionToken, companyId);
        FinancialYear year = activeYear(companyId);
        List<StatementRow> revenue = rows.stream()
                .filter(row -> row.accountType().equals("REVENUE"))
                .map(row -> statementRow(row, normalAmount(row)))
                .toList();
        List<StatementRow> expenses = rows.stream()
                .filter(row -> row.accountType().equals("EXPENSE"))
                .map(row -> statementRow(row, normalAmount(row)))
                .toList();
        BigDecimal totalRevenue = statementTotal(revenue);
        BigDecimal totalExpenses = statementTotal(expenses);
        return new ProfitAndLossReport(
                year.startsOn(), year.endsOn(), revenue, expenses,
                totalRevenue, totalExpenses, totalRevenue.subtract(totalExpenses)
        );
    }

    @Transactional(readOnly = true)
    public BalanceSheetReport balanceSheet(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        FinancialYear year = activeYear(companyId);
        List<TrialBalanceRow> rows = balancesThrough(companyId, year.endsOn());
        List<StatementRow> assets = rows.stream()
                .filter(row -> row.accountType().equals("ASSET"))
                .map(row -> statementRow(row, normalAmount(row)))
                .toList();
        List<StatementRow> liabilities = rows.stream()
                .filter(row -> row.accountType().equals("LIABILITY"))
                .map(row -> statementRow(row, normalAmount(row)))
                .toList();
        List<StatementRow> equity = rows.stream()
                .filter(row -> row.accountType().equals("EQUITY"))
                .map(row -> statementRow(row, normalAmount(row)))
                .toList();
        BigDecimal totalAssets = statementTotal(assets);
        BigDecimal totalLiabilities = statementTotal(liabilities);
        BigDecimal totalEquity = statementTotal(equity);
        BigDecimal accumulatedEarnings = rows.stream()
                .filter(row -> row.accountType().equals("REVENUE") || row.accountType().equals("EXPENSE"))
                .map(row -> row.accountType().equals("REVENUE") ? normalAmount(row) : normalAmount(row).negate())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalLiabilitiesAndEquity = totalLiabilities.add(totalEquity).add(accumulatedEarnings);
        return new BalanceSheetReport(
                year.endsOn(), assets, liabilities, equity, accumulatedEarnings,
                totalAssets, totalLiabilitiesAndEquity, totalAssets.compareTo(totalLiabilitiesAndEquity) == 0
        );
    }

    @Transactional(readOnly = true)
    public List<LedgerRow> accountLedger(String sessionToken, String companyId, String accountId) {
        requireMembership(sessionToken, companyId);
        String normalBalance = jdbc.query("""
                SELECT normal_balance FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                """,
                result -> result.next() ? result.getString(1) : null,
                accountId, companyId
        );
        if (normalBalance == null) throw new AccountingConflictException("Account was not found in this company.");
        FinancialYear year = activeYear(companyId);
        BigDecimal openingBalanceRaw = amount(jdbc.queryForObject("""
                SELECT COALESCE(SUM(l.debit), 0) - COALESCE(SUM(l.credit), 0)
                FROM charvix_one.journal_lines l
                JOIN charvix_one.journal_entries e
                  ON e.id = l.journal_entry_id AND e.company_id = l.company_id
                WHERE l.company_id = ? AND l.account_id = ? AND e.status = 'POSTED'
                  AND e.entry_date < ?
                """, BigDecimal.class, companyId, accountId, year.startsOn()));
        BigDecimal openingBalance = normalBalance.equals("DEBIT") ? openingBalanceRaw : openingBalanceRaw.negate();
        List<LedgerRow> rows = jdbc.query("""
                SELECT e.id, e.reference, e.entry_date, e.description,
                       l.description AS line_description, l.debit, l.credit
                FROM charvix_one.journal_lines l
                JOIN charvix_one.journal_entries e
                  ON e.id = l.journal_entry_id AND e.company_id = l.company_id
                WHERE l.company_id = ? AND l.account_id = ? AND e.status = 'POSTED'
                  AND e.entry_date BETWEEN ? AND ?
                ORDER BY e.entry_date, e.created_at, l.created_at
                """,
                (result, row) -> new LedgerRow(
                        result.getString("id"),
                        result.getString("reference"),
                        result.getObject("entry_date", LocalDate.class),
                        result.getString("description"),
                        result.getString("line_description"),
                        result.getBigDecimal("debit"),
                        result.getBigDecimal("credit"),
                        BigDecimal.ZERO,
                        false
                ),
                companyId, accountId, year.startsOn(), year.endsOn()
        );
        BigDecimal running = openingBalance;
        List<LedgerRow> withRunningBalance = new ArrayList<>();
        if (openingBalance.signum() != 0) {
            withRunningBalance.add(new LedgerRow(
                    "", "OPENING", year.startsOn(), "Opening balance", null,
                    BigDecimal.ZERO, BigDecimal.ZERO, openingBalance, true
            ));
        }
        for (LedgerRow row : rows) {
            BigDecimal movement = normalBalance.equals("DEBIT")
                    ? row.debit().subtract(row.credit())
                    : row.credit().subtract(row.debit());
            running = running.add(movement);
            withRunningBalance.add(new LedgerRow(
                    row.journalId(), row.reference(), row.entryDate(), row.description(),
                    row.lineDescription(), row.debit(), row.credit(), running, false
            ));
        }
        return withRunningBalance;
    }

    private void lockCompany(String companyId) {
        jdbc.queryForObject(
                "SELECT id FROM charvix_one.companies WHERE id = ? FOR UPDATE",
                String.class,
                companyId
        );
    }

    private static BigDecimal normalAmount(TrialBalanceRow row) {
        return row.normalBalance().equals("DEBIT") ? row.balance() : row.balance().negate();
    }

    private static StatementRow statementRow(TrialBalanceRow row, BigDecimal amount) {
        return new StatementRow(row.accountId(), row.code(), row.name(), amount);
    }

    private static BigDecimal statementTotal(List<StatementRow> rows) {
        return rows.stream().map(StatementRow::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private List<TrialBalanceRow> balancesThrough(String companyId, LocalDate endDate) {
        return jdbc.query("""
                SELECT a.id, a.code, a.name, a.account_type, a.normal_balance, a.is_cash_bank,
                       COALESCE(SUM(CASE WHEN e.id IS NOT NULL THEN l.debit ELSE 0 END), 0) AS debit_total,
                       COALESCE(SUM(CASE WHEN e.id IS NOT NULL THEN l.credit ELSE 0 END), 0) AS credit_total
                FROM charvix_one.accounts a
                LEFT JOIN charvix_one.journal_lines l
                  ON l.account_id = a.id AND l.company_id = a.company_id
                LEFT JOIN charvix_one.journal_entries e
                  ON e.id = l.journal_entry_id AND e.company_id = l.company_id
                 AND e.status = 'POSTED' AND e.entry_date <= ?
                WHERE a.company_id = ?
                GROUP BY a.id, a.code, a.name, a.account_type, a.normal_balance, a.is_cash_bank
                ORDER BY a.code
                """,
                (result, row) -> {
                    BigDecimal debits = result.getBigDecimal("debit_total");
                    BigDecimal credits = result.getBigDecimal("credit_total");
                    return new TrialBalanceRow(
                            result.getString("id"),
                            result.getString("code"),
                            result.getString("name"),
                            result.getString("account_type"),
                            result.getString("normal_balance"),
                            result.getBoolean("is_cash_bank"),
                            debits,
                            credits,
                            debits.subtract(credits)
                    );
                },
                endDate, companyId
        );
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(AccountingService::unauthenticated);
        Integer membership = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (membership == null || membership != 1) {
            throw new AccountingAccessDeniedException();
        }
        return user;
    }

    private FinancialYear activeYear(String companyId) {
        List<FinancialYear> years = jdbc.query("""
                SELECT id, name, starts_on, ends_on FROM charvix_one.financial_years
                WHERE company_id = ? AND status = 'active'
                """,
                (result, row) -> new FinancialYear(
                        result.getString("id"),
                        result.getString("name"),
                        result.getObject("starts_on", LocalDate.class),
                        result.getObject("ends_on", LocalDate.class)
                ),
                companyId
        );
        if (years.size() != 1) throw new AccountingConflictException("An active financial year is required.");
        return years.getFirst();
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
            throw new IllegalStateException("Could not record accounting audit details", impossible);
        }
    }

    private static BigDecimal amount(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private static String normalBalance(String accountType) {
        return switch (accountType.toUpperCase()) {
            case "ASSET", "EXPENSE" -> "DEBIT";
            case "LIABILITY", "EQUITY", "REVENUE" -> "CREDIT";
            default -> throw new AccountingConflictException("Choose a valid account type.");
        };
    }

    private static String financialYearName(LocalDate startsOn, LocalDate endsOn) {
        return "FY " + startsOn.getYear() + "-" + endsOn.getYear();
    }

    private static String truncate(String value, int maxLength) {
        return value.length() <= maxLength ? value : value.substring(0, maxLength);
    }

    private static UnauthenticatedException unauthenticated() {
        return new UnauthenticatedException();
    }

    private record DefaultAccount(String code, String name, String type, boolean cashBank) {}
    private record FinancialYear(String id, String name, LocalDate startsOn, LocalDate endsOn) {}
    private record PeriodTotals(BigDecimal debits, BigDecimal credits) {}
    private record JournalSource(String id, String reference, String description, String entryKind, String reversalOfId) {}
    private record CashMovement(LocalDate entryDate, BigDecimal change) {}
    private record MonthlyCashFlow(BigDecimal inflows, BigDecimal outflows) {}

    public record CreateAccountRequest(String code, String name, String accountType, Boolean isCashBank) {}
    public record CreateJournalRequest(String reference, LocalDate entryDate, String description, List<CreateJournalLine> lines) {}
    public record CreateJournalLine(
            String accountId, String description, BigDecimal debit, BigDecimal credit,
            String costCentreId, String projectId
    ) {
        public CreateJournalLine(String accountId, String description, BigDecimal debit, BigDecimal credit) {
            this(accountId, description, debit, credit, null, null);
        }
    }
    public record ReverseJournalRequest(LocalDate reversalDate, String reason) {}
    public record AccountSummary(String id, String code, String name, String accountType, String normalBalance,
                                 boolean cashBank, boolean system, boolean active) {}
    public record JournalSummary(String id, String reference, LocalDate entryDate, String description,
                                 BigDecimal amount, int lineCount, String entryKind, boolean reversed, boolean reversal) {}
    public record TrialBalanceRow(String accountId, String code, String name, String accountType, String normalBalance,
                                  boolean cashBank, BigDecimal debits, BigDecimal credits, BigDecimal balance) {}
    public record LedgerRow(String journalId, String reference, LocalDate entryDate, String description,
                            String lineDescription, BigDecimal debit, BigDecimal credit, BigDecimal runningBalance,
                            boolean openingBalance) {}
    public record StatementRow(String accountId, String code, String name, BigDecimal amount) {}
    public record ProfitAndLossReport(LocalDate startsOn, LocalDate endsOn, List<StatementRow> revenue,
                                     List<StatementRow> expenses, BigDecimal totalRevenue,
                                     BigDecimal totalExpenses, BigDecimal netProfit) {}
    public record BalanceSheetReport(LocalDate asOf, List<StatementRow> assets, List<StatementRow> liabilities,
                                     List<StatementRow> equity, BigDecimal accumulatedEarnings,
                                     BigDecimal totalAssets, BigDecimal totalLiabilitiesAndEquity,
                                     boolean balanced) {}
    public record FinancialYearSummary(String id, String name, LocalDate startsOn, LocalDate endsOn) {}
    public record PeriodCloseResult(
            String closedFinancialYearId, String closedFinancialYearName,
            LocalDate closedStartsOn, LocalDate closedEndsOn, BigDecimal retainedEarningsTransfer,
            String activeFinancialYearId, String activeFinancialYearName,
            LocalDate activeStartsOn, LocalDate activeEndsOn
    ) {}
    public record MonthlyCashFlowRow(String month, BigDecimal inflows, BigDecimal outflows, BigDecimal netChange) {}
    public record CashFlowReport(
            LocalDate startsOn, LocalDate endsOn, BigDecimal openingCash, BigDecimal cashInflows,
            BigDecimal cashOutflows, BigDecimal netChange, BigDecimal closingCash,
            List<MonthlyCashFlowRow> months
    ) {}

    public static class UnauthenticatedException extends RuntimeException {}
    public static class AccountingAccessDeniedException extends RuntimeException {}
    public static class AccountingConflictException extends RuntimeException {
        public AccountingConflictException(String message) { super(message); }
    }
}
