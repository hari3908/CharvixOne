package com.charvix.service.personal;

import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Currency;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class PersonalFinanceService {
    private static final BigDecimal ZERO = new BigDecimal("0.0000");
    private final JdbcTemplate jdbc;
    private final AuthService auth;
    private final ObjectMapper objectMapper;

    public PersonalFinanceService(JdbcTemplate jdbc, AuthService auth, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.auth = auth;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public PersonalOverview overview(String token) {
        AuthUser user = requireUser(token);
        List<PersonalAccount> accounts = accounts(user.getId());
        BigDecimal assets = accounts.stream().filter(row -> row.accountType().equals("ASSET"))
                .map(PersonalAccount::balance).reduce(ZERO, BigDecimal::add);
        BigDecimal liabilities = accounts.stream().filter(row -> row.accountType().equals("LIABILITY"))
                .map(PersonalAccount::balance).reduce(ZERO, BigDecimal::add);
        LocalDate month = LocalDate.now().withDayOfMonth(1);
        List<BigDecimal> totals = jdbc.query("""
                SELECT COALESCE(SUM(CASE WHEN direction = 'INCOME' THEN amount ELSE 0 END), 0) AS income,
                       COALESCE(SUM(CASE WHEN direction = 'EXPENSE' THEN amount ELSE 0 END), 0) AS expenses
                FROM charvix_one.personal_transactions
                WHERE user_id = ? AND transaction_date >= ? AND transaction_date < ?
                """, (row, n) -> List.of(row.getBigDecimal("income"), row.getBigDecimal("expenses")),
                user.getId(), month, month.plusMonths(1)).getFirst();
        return new PersonalOverview(settingsCurrency(user.getId()), assets, liabilities, assets.subtract(liabilities),
                totals.get(0), totals.get(1), accounts.size());
    }

    @Transactional(readOnly = true)
    public List<PersonalAccount> listAccounts(String token) {
        AuthUser user = requireUser(token);
        return accounts(user.getId());
    }

    @Transactional
    public PersonalAccount createAccount(String token, CreateAccountRequest request) {
        AuthUser user = requireUser(token);
        ensureSettings(user.getId());
        String name = request.name().trim();
        String type = request.accountType().trim().toUpperCase();
        BigDecimal opening = money(request.openingBalance());
        if (name.isEmpty()) throw new PersonalConflictException("Account name is required.");
        if (!type.equals("ASSET") && !type.equals("LIABILITY")) {
            throw new PersonalConflictException("Choose an asset or liability account.");
        }
        if (opening.signum() < 0) throw new PersonalConflictException("Opening balance cannot be negative.");
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_accounts
                        (id, user_id, name, account_type, opening_balance)
                    VALUES (?, ?, ?, ?, ?)
                    """, id, user.getId(), name, type, opening);
        } catch (DuplicateKeyException duplicate) {
            throw new PersonalConflictException("A personal account with this name already exists.");
        }
        audit(user.getId(), "personal.account-created", Map.of(
                "accountId", id, "name", name, "accountType", type
        ));
        return accounts(user.getId()).stream().filter(row -> row.id().equals(id)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved personal account could not be loaded."));
    }

    @Transactional(readOnly = true)
    public List<PersonalTransaction> listTransactions(String token) {
        AuthUser user = requireUser(token);
        return jdbc.query("""
                SELECT t.id, t.account_id, a.name AS account_name, t.transaction_date, t.direction,
                       t.amount, t.category, t.description
                FROM charvix_one.personal_transactions t
                JOIN charvix_one.personal_accounts a
                  ON a.id = t.account_id AND a.user_id = t.user_id
                WHERE t.user_id = ?
                ORDER BY t.transaction_date DESC, t.created_at DESC
                LIMIT 200
                """, (row, n) -> new PersonalTransaction(
                row.getString("id"), row.getString("account_id"), row.getString("account_name"),
                row.getObject("transaction_date", LocalDate.class), row.getString("direction"),
                row.getBigDecimal("amount"), row.getString("category"), row.getString("description")
        ), user.getId());
    }

    @Transactional(readOnly = true)
    public String exportTransactionsCsv(String token) {
        AuthUser user = requireUser(token);
        List<String> rows = jdbc.query("""
                SELECT t.account_id, t.transaction_date, t.direction, t.amount, t.category, t.description
                FROM charvix_one.personal_transactions t
                WHERE t.user_id = ?
                ORDER BY t.transaction_date, t.created_at
                """, (row, n) -> String.join(",",
                csvCell(row.getString("account_id")),
                csvCell(row.getObject("transaction_date", LocalDate.class).toString()),
                csvCell(row.getString("direction")),
                row.getBigDecimal("amount").toPlainString(),
                csvCell(row.getString("category")),
                csvCell(row.getString("description"))
        ), user.getId());
        return "account_id,transaction_date,direction,amount,category,description\r\n" +
                String.join("\r\n", rows) + (rows.isEmpty() ? "" : "\r\n");
    }

    @Transactional
    public PersonalImportSummary importTransactionsCsv(String token, String csv) {
        AuthUser user = requireUser(token);
        if (csv == null || csv.isBlank() || csv.length() > 2_000_000) {
            throw new PersonalConflictException("Choose a non-empty CSV file smaller than 2 MB.");
        }
        List<ImportedPersonalTransaction> imports = parsePersonalTransactionsCsv(csv, user.getId());
        String fileHash = sha256(csv);
        jdbc.queryForObject("""
                SELECT id FROM charvix_one.auth_users WHERE id = ? FOR UPDATE
                """, String.class, user.getId());
        List<Integer> existingImports = jdbc.query("""
                SELECT imported_count FROM charvix_one.personal_import_batches
                WHERE user_id = ? AND file_sha256 = ?
                """, (row, n) -> row.getInt("imported_count"), user.getId(), fileHash);
        if (!existingImports.isEmpty()) return new PersonalImportSummary(existingImports.getFirst(), true);
        jdbc.update("""
                INSERT INTO charvix_one.personal_import_batches (id, user_id, file_sha256, imported_count)
                VALUES (?, ?, ?, ?)
                """, UUID.randomUUID().toString(), user.getId(), fileHash, imports.size());
        for (ImportedPersonalTransaction imported : imports) {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_transactions
                        (id, user_id, account_id, transaction_date, direction, amount, category, description)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, UUID.randomUUID().toString(), user.getId(), imported.accountId(),
                    imported.transactionDate(), imported.direction(), imported.amount(),
                    imported.category(), imported.description());
        }
        audit(user.getId(), "personal.transactions-imported", Map.of(
                "importBatchId", fileHash, "importedCount", imports.size()
        ));
        return new PersonalImportSummary(imports.size(), false);
    }

    @Transactional
    public PersonalTransaction createTransaction(String token, CreateTransactionRequest request) {
        AuthUser user = requireUser(token);
        String category = request.category().trim();
        String description = request.description().trim();
        String direction = request.direction().trim().toUpperCase();
        BigDecimal amount = money(request.amount());
        if (!direction.equals("INCOME") && !direction.equals("EXPENSE")) {
            throw new PersonalConflictException("Choose income or expense.");
        }
        if (category.isEmpty() || description.isEmpty() || amount.signum() <= 0) {
            throw new PersonalConflictException("Enter a category, description, and positive amount.");
        }
        if (request.transactionDate().isAfter(LocalDate.now())) {
            throw new PersonalConflictException("Transaction date cannot be in the future.");
        }
        Integer accountCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_accounts
                WHERE id = ? AND user_id = ? AND is_active = TRUE
                """, Integer.class, request.accountId(), user.getId());
        if (accountCount == null || accountCount != 1) {
            throw new PersonalConflictException("Choose an active account in your personal workspace.");
        }
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.personal_transactions
                    (id, user_id, account_id, transaction_date, direction, amount, category, description)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, id, user.getId(), request.accountId(), request.transactionDate(), direction, amount,
                category, description);
        audit(user.getId(), "personal.transaction-created", Map.of(
                "transactionId", id, "direction", direction, "amount", amount, "category", category
        ));
        return listTransactions(token).stream().filter(row -> row.id().equals(id)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved personal transaction could not be loaded."));
    }

    @Transactional(readOnly = true)
    public List<PersonalRecurringTransaction> listRecurringTransactions(String token) {
        AuthUser user = requireUser(token);
        return recurringTransactions(user.getId());
    }

    @Transactional
    public PersonalRecurringTransaction createRecurringTransaction(
            String token, CreateRecurringTransactionRequest request
    ) {
        AuthUser user = requireUser(token);
        String direction = request.direction().trim().toUpperCase();
        String category = request.category().trim();
        String description = request.description().trim();
        BigDecimal amount = money(request.amount());
        if (!direction.equals("INCOME") && !direction.equals("EXPENSE")) {
            throw new PersonalConflictException("Choose income or expense.");
        }
        if (category.isEmpty() || description.isEmpty() || amount.signum() <= 0 ||
                request.intervalMonths() < 1 || request.intervalMonths() > 120) {
            throw new PersonalConflictException("Enter a category, description, positive amount, and interval from 1 to 120 months.");
        }
        Integer accountCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_accounts
                WHERE id = ? AND user_id = ? AND is_active = TRUE
                """, Integer.class, request.accountId(), user.getId());
        if (accountCount == null || accountCount != 1) {
            throw new PersonalConflictException("Choose an active account in your personal workspace.");
        }
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.personal_recurring_transactions
                    (id, user_id, account_id, next_run_date, anchor_day, interval_months,
                     direction, amount, category, description)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, user.getId(), request.accountId(), request.startDate(),
                request.startDate().getDayOfMonth(), request.intervalMonths(), direction, amount, category, description);
        audit(user.getId(), "personal.recurring-transaction-created", Map.of(
                "recurringTransactionId", id, "nextRunDate", request.startDate(),
                "intervalMonths", request.intervalMonths(), "amount", amount
        ));
        return findRecurringTransaction(user.getId(), id);
    }

    @Transactional
    public PersonalRecurringTransaction recordRecurringTransaction(String token, String recurringTransactionId) {
        AuthUser user = requireUser(token);
        List<PersonalRecurringTransaction> matches = jdbc.query("""
                SELECT r.id, r.account_id, a.name AS account_name, r.next_run_date, r.direction,
                       r.amount, r.category, r.description, r.interval_months, r.is_active
                FROM charvix_one.personal_recurring_transactions r
                JOIN charvix_one.personal_accounts a
                  ON a.id = r.account_id AND a.user_id = r.user_id
                WHERE r.id = ? AND r.user_id = ?
                FOR UPDATE
                """, recurringTransactionMapper(), recurringTransactionId, user.getId());
        PersonalRecurringTransaction recurring = matches.stream().findFirst()
                .orElseThrow(() -> new PersonalConflictException("Recurring transaction not found."));
        if (!recurring.active()) throw new PersonalConflictException("This recurring transaction is inactive.");
        LocalDate today = LocalDate.now();
        if (recurring.nextRunDate().isAfter(today)) {
            throw new PersonalConflictException("This recurring transaction is not due yet.");
        }
        jdbc.update("""
                INSERT INTO charvix_one.personal_transactions
                    (id, user_id, account_id, transaction_date, direction, amount, category, description)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID().toString(), user.getId(), recurring.accountId(),
                recurring.nextRunDate(), recurring.direction(), recurring.amount(),
                recurring.category(), recurring.description());
        LocalDate nextRunDate = nextMonthlyOccurrence(recurring.nextRunDate(),
                recurring.intervalMonths(), recurringAnchorDay(user.getId(), recurringTransactionId));
        jdbc.update("""
                UPDATE charvix_one.personal_recurring_transactions
                SET next_run_date = ? WHERE id = ? AND user_id = ?
                """, nextRunDate, recurringTransactionId, user.getId());
        audit(user.getId(), "personal.recurring-transaction-recorded", Map.of(
                "recurringTransactionId", recurringTransactionId, "transactionDate", recurring.nextRunDate(),
                "nextRunDate", nextRunDate, "amount", recurring.amount()
        ));
        return findRecurringTransaction(user.getId(), recurringTransactionId);
    }

    @Transactional(readOnly = true)
    public List<PersonalReminder> listReminders(String token) {
        AuthUser user = requireUser(token);
        return reminders(user.getId());
    }

    @Transactional
    public PersonalReminder createReminder(String token, CreateReminderRequest request) {
        AuthUser user = requireUser(token);
        String title = request.title().trim();
        if (title.isEmpty()) throw new PersonalConflictException("Reminder title is required.");
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO charvix_one.personal_reminders (id, user_id, title, due_date)
                VALUES (?, ?, ?, ?)
                """, id, user.getId(), title, request.dueDate());
        audit(user.getId(), "personal.reminder-created", Map.of(
                "reminderId", id, "title", title, "dueDate", request.dueDate()
        ));
        return findReminder(user.getId(), id);
    }

    @Transactional
    public PersonalReminder completeReminder(String token, String reminderId) {
        AuthUser user = requireUser(token);
        int updated = jdbc.update("""
                UPDATE charvix_one.personal_reminders
                SET completed_at = COALESCE(completed_at, ?)
                WHERE id = ? AND user_id = ?
                """, OffsetDateTime.now(), reminderId, user.getId());
        if (updated != 1) throw new PersonalConflictException("Reminder not found.");
        audit(user.getId(), "personal.reminder-completed", Map.of("reminderId", reminderId));
        return findReminder(user.getId(), reminderId);
    }

    @Transactional(readOnly = true)
    public List<PersonalCard> listCards(String token) {
        AuthUser user = requireUser(token);
        return cards(user.getId());
    }

    @Transactional
    public PersonalCard createCard(String token, CreatePersonalCardRequest request) {
        AuthUser user = requireUser(token);
        String displayName = request.displayName().trim();
        String issuer = request.issuer().trim();
        String lastFour = request.lastFour().trim();
        BigDecimal creditLimit = money(request.creditLimit());
        if (displayName.isEmpty() || issuer.isEmpty() || !lastFour.matches("\\d{4}") ||
                creditLimit.signum() <= 0 ||
                request.statementDay() < 1 || request.statementDay() > 28 ||
                request.paymentDueDay() < 1 || request.paymentDueDay() > 28) {
            throw new PersonalConflictException("Enter a card name, issuer, last four digits, positive limit, and statement/due days from 1 to 28.");
        }
        ensureSettings(user.getId());
        String accountId = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_accounts
                        (id, user_id, name, account_type, opening_balance)
                    VALUES (?, ?, ?, 'LIABILITY', 0)
                    """, accountId, user.getId(), "Credit card - " + displayName);
        } catch (DuplicateKeyException duplicate) {
            throw new PersonalConflictException("A personal account already uses this card name.");
        }
        String cardId = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_cards
                        (id, user_id, account_id, display_name, issuer, last_four,
                         credit_limit, statement_day, payment_due_day)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, cardId, user.getId(), accountId, displayName, issuer, lastFour,
                    creditLimit, request.statementDay(), request.paymentDueDay());
        } catch (DuplicateKeyException duplicate) {
            throw new PersonalConflictException("A personal card with this name already exists.");
        }
        audit(user.getId(), "personal.card-created", Map.of(
                "cardId", cardId, "accountId", accountId, "displayName", displayName,
                "lastFour", lastFour, "creditLimit", creditLimit
        ));
        return cards(user.getId()).stream().filter(card -> card.id().equals(cardId)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved personal card could not be loaded."));
    }

    @Transactional(readOnly = true)
    public List<PersonalLoan> listLoans(String token) {
        AuthUser user = requireUser(token);
        return loans(user.getId());
    }

    @Transactional
    public PersonalLoan createLoan(String token, CreatePersonalLoanRequest request) {
        AuthUser user = requireUser(token);
        String name = request.name().trim();
        String lender = request.lender().trim();
        BigDecimal principal = money(request.principal());
        BigDecimal annualRate = request.annualInterestRate().setScale(4, RoundingMode.HALF_UP);
        if (name.isEmpty() || lender.isEmpty() || principal.signum() <= 0 ||
                annualRate.signum() < 0 || annualRate.compareTo(new BigDecimal("100")) > 0 ||
                request.termMonths() < 1 || request.termMonths() > 600) {
            throw new PersonalConflictException("Enter a loan name, lender, positive principal, rate up to 100%, and term from 1 to 600 months.");
        }
        PersonalAccount proceedsAccount = accounts(user.getId()).stream()
                .filter(account -> account.id().equals(request.proceedsAccountId()))
                .findFirst()
                .orElseThrow(() -> new PersonalConflictException("Choose an active personal asset account for the loan proceeds."));
        if (!proceedsAccount.accountType().equals("ASSET")) {
            throw new PersonalConflictException("Loan proceeds must be deposited into an asset account.");
        }
        ensureSettings(user.getId());
        String liabilityAccountId = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_accounts
                        (id, user_id, name, account_type, opening_balance)
                    VALUES (?, ?, ?, 'LIABILITY', ?)
                    """, liabilityAccountId, user.getId(), "Loan - " + name, principal);
        } catch (DuplicateKeyException duplicate) {
            throw new PersonalConflictException("A personal account already uses this loan name.");
        }
        String loanId = UUID.randomUUID().toString();
        BigDecimal monthlyPayment = calculateLoanPayment(principal, annualRate, request.termMonths());
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_loans
                        (id, user_id, account_id, name, lender, original_principal,
                         annual_interest_rate, term_months, monthly_payment,
                         next_payment_date, anchor_day)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, loanId, user.getId(), liabilityAccountId, name, lender, principal, annualRate,
                    request.termMonths(), monthlyPayment, request.firstPaymentDate(),
                    request.firstPaymentDate().getDayOfMonth());
        } catch (DuplicateKeyException duplicate) {
            throw new PersonalConflictException("A personal loan with this name already exists.");
        }
        jdbc.update("""
                INSERT INTO charvix_one.personal_transactions
                    (id, user_id, account_id, transaction_date, direction, amount, category, description)
                VALUES (?, ?, ?, ?, 'INCOME', ?, 'Loan proceeds', ?)
                """, UUID.randomUUID().toString(), user.getId(), proceedsAccount.id(), LocalDate.now(),
                principal, "Loan proceeds: " + name);
        audit(user.getId(), "personal.loan-created", Map.of(
                "loanId", loanId, "name", name, "lender", lender,
                "principal", principal, "annualInterestRate", annualRate, "termMonths", request.termMonths()
        ));
        return findLoan(user.getId(), loanId);
    }

    @Transactional
    public PersonalLoan recordLoanPayment(String token, String loanId, RecordPersonalLoanPaymentRequest request) {
        AuthUser user = requireUser(token);
        List<LoanSchedule> matches = jdbc.query("""
                SELECT id, account_id, name, annual_interest_rate, monthly_payment,
                       next_payment_date, anchor_day, closed_at
                FROM charvix_one.personal_loans
                WHERE id = ? AND user_id = ?
                FOR UPDATE
                """, (row, n) -> new LoanSchedule(
                row.getString("id"), row.getString("account_id"), row.getString("name"),
                row.getBigDecimal("annual_interest_rate"), row.getBigDecimal("monthly_payment"),
                row.getObject("next_payment_date", LocalDate.class), row.getInt("anchor_day"),
                row.getObject("closed_at", OffsetDateTime.class) != null
        ), loanId, user.getId());
        LoanSchedule loan = matches.stream().findFirst()
                .orElseThrow(() -> new PersonalConflictException("Personal loan not found."));
        if (loan.closed() || loan.nextPaymentDate() == null) {
            throw new PersonalConflictException("This loan is already paid off.");
        }
        if (loan.nextPaymentDate().isAfter(LocalDate.now())) {
            throw new PersonalConflictException("The next EMI is not due yet.");
        }
        PersonalAccount paymentAccount = accounts(user.getId()).stream()
                .filter(account -> account.id().equals(request.paymentAccountId()))
                .findFirst()
                .orElseThrow(() -> new PersonalConflictException("Choose an active personal asset account for the EMI."));
        if (!paymentAccount.accountType().equals("ASSET")) {
            throw new PersonalConflictException("Loan payments must be made from an asset account.");
        }
        PersonalAccount liabilityAccount = accounts(user.getId()).stream()
                .filter(account -> account.id().equals(loan.accountId()))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Loan liability account could not be loaded."));
        BigDecimal outstanding = liabilityAccount.balance();
        if (outstanding.signum() <= 0) throw new IllegalStateException("Open loan has no outstanding principal.");
        BigDecimal monthlyInterest = outstanding
                .multiply(loan.annualInterestRate())
                .divide(new BigDecimal("1200"), 4, RoundingMode.HALF_UP);
        BigDecimal finalAmount = outstanding.add(monthlyInterest);
        BigDecimal totalPayment = loan.monthlyPayment().min(finalAmount);
        BigDecimal principalPayment = totalPayment.subtract(monthlyInterest).min(outstanding);
        if (principalPayment.signum() <= 0) {
            throw new PersonalConflictException("The scheduled EMI does not cover this period's interest.");
        }
        LocalDate paidDate = LocalDate.now();
        jdbc.update("""
                INSERT INTO charvix_one.personal_loan_payments
                    (id, user_id, loan_id, payment_account_id, scheduled_date, paid_date,
                     total_amount, principal_amount, interest_amount)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID().toString(), user.getId(), loan.id(), paymentAccount.id(),
                loan.nextPaymentDate(), paidDate, totalPayment, principalPayment, monthlyInterest);
        jdbc.update("""
                INSERT INTO charvix_one.personal_transactions
                    (id, user_id, account_id, transaction_date, direction, amount, category, description)
                VALUES (?, ?, ?, ?, 'EXPENSE', ?, 'Loan payment', ?)
                """, UUID.randomUUID().toString(), user.getId(), paymentAccount.id(),
                paidDate, totalPayment, "EMI payment: " + loan.name());
        jdbc.update("""
                INSERT INTO charvix_one.personal_transactions
                    (id, user_id, account_id, transaction_date, direction, amount, category, description)
                VALUES (?, ?, ?, ?, 'INCOME', ?, 'Loan principal', ?)
                """, UUID.randomUUID().toString(), user.getId(), loan.accountId(),
                paidDate, principalPayment, "Principal repayment: " + loan.name());
        BigDecimal remaining = outstanding.subtract(principalPayment);
        if (remaining.signum() == 0) {
            jdbc.update("""
                    UPDATE charvix_one.personal_loans SET next_payment_date = NULL, closed_at = ?
                    WHERE id = ? AND user_id = ?
                    """, OffsetDateTime.now(), loan.id(), user.getId());
        } else {
            LocalDate nextDate = nextMonthlyOccurrence(
                    loan.nextPaymentDate(), 1, loan.anchorDay()
            );
            jdbc.update("""
                    UPDATE charvix_one.personal_loans SET next_payment_date = ?
                    WHERE id = ? AND user_id = ?
                    """, nextDate, loan.id(), user.getId());
        }
        audit(user.getId(), "personal.loan-payment-recorded", Map.of(
                "loanId", loan.id(), "scheduledDate", loan.nextPaymentDate(),
                "paidDate", paidDate, "totalAmount", totalPayment,
                "principalAmount", principalPayment, "interestAmount", monthlyInterest
        ));
        return findLoan(user.getId(), loan.id());
    }

    @Transactional(readOnly = true)
    public List<PersonalBudget> listBudgets(String token) {
        AuthUser user = requireUser(token);
        return jdbc.query("""
                SELECT b.id, b.month_start, b.category, b.limit_amount,
                       COALESCE(SUM(t.amount), 0) AS spent
                FROM charvix_one.personal_budgets b
                LEFT JOIN charvix_one.personal_transactions t
                  ON t.user_id = b.user_id AND t.category = b.category AND t.direction = 'EXPENSE'
                  AND EXTRACT(YEAR FROM t.transaction_date) = EXTRACT(YEAR FROM b.month_start)
                  AND EXTRACT(MONTH FROM t.transaction_date) = EXTRACT(MONTH FROM b.month_start)
                WHERE b.user_id = ?
                GROUP BY b.id
                ORDER BY b.month_start DESC, b.category
                """, (row, n) -> new PersonalBudget(
                row.getString("id"), row.getObject("month_start", LocalDate.class),
                row.getString("category"), row.getBigDecimal("limit_amount"),
                row.getBigDecimal("spent"), row.getBigDecimal("limit_amount").subtract(row.getBigDecimal("spent"))
        ), user.getId());
    }

    @Transactional
    public PersonalBudget createBudget(String token, CreateBudgetRequest request) {
        AuthUser user = requireUser(token);
        String category = request.category().trim();
        BigDecimal limit = money(request.limitAmount());
        if (!request.monthStart().equals(request.monthStart().withDayOfMonth(1)) ||
                category.isEmpty() || limit.signum() <= 0) {
            throw new PersonalConflictException("Choose a month, category, and positive budget amount.");
        }
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_budgets
                        (id, user_id, month_start, category, limit_amount)
                    VALUES (?, ?, ?, ?, ?)
                    """, id, user.getId(), request.monthStart(), category, limit);
        } catch (DuplicateKeyException duplicate) {
            throw new PersonalConflictException("A budget already exists for that category and month.");
        }
        audit(user.getId(), "personal.budget-created", Map.of(
                "budgetId", id, "monthStart", request.monthStart(), "category", category, "limit", limit
        ));
        return listBudgets(token).stream().filter(row -> row.id().equals(id)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved personal budget could not be loaded."));
    }

    @Transactional(readOnly = true)
    public List<PersonalGoal> listGoals(String token) {
        AuthUser user = requireUser(token);
        return jdbc.query("""
                SELECT id, name, target_amount, saved_amount, due_date
                FROM charvix_one.personal_goals
                WHERE user_id = ?
                ORDER BY due_date NULLS LAST, name
                """, (row, n) -> new PersonalGoal(
                row.getString("id"), row.getString("name"), row.getBigDecimal("target_amount"),
                row.getBigDecimal("saved_amount"), row.getObject("due_date", LocalDate.class)
        ), user.getId());
    }

    @Transactional
    public PersonalGoal createGoal(String token, CreateGoalRequest request) {
        AuthUser user = requireUser(token);
        String name = request.name().trim();
        BigDecimal target = money(request.targetAmount());
        BigDecimal saved = money(request.savedAmount());
        if (name.isEmpty() || target.signum() <= 0 || saved.signum() < 0 || saved.compareTo(target) > 0) {
            throw new PersonalConflictException("Enter a name, positive target, and saved amount not exceeding the target.");
        }
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_goals
                        (id, user_id, name, target_amount, saved_amount, due_date)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, id, user.getId(), name, target, saved, request.dueDate());
        } catch (DuplicateKeyException duplicate) {
            throw new PersonalConflictException("A savings goal with this name already exists.");
        }
        audit(user.getId(), "personal.goal-created", Map.of("goalId", id, "name", name, "target", target));
        return findGoal(user.getId(), id);
    }

    @Transactional
    public PersonalGoal updateGoal(String token, String goalId, UpdateGoalRequest request) {
        AuthUser user = requireUser(token);
        BigDecimal saved = money(request.savedAmount());
        if (saved.signum() < 0) throw new PersonalConflictException("Saved amount cannot be negative.");
        int updated = jdbc.update("""
                UPDATE charvix_one.personal_goals SET saved_amount = ?
                WHERE id = ? AND user_id = ? AND ? <= target_amount
                """, saved, goalId, user.getId(), saved);
        if (updated != 1) throw new PersonalConflictException("Saved amount cannot exceed the goal target.");
        audit(user.getId(), "personal.goal-progress-updated", Map.of("goalId", goalId, "savedAmount", saved));
        return findGoal(user.getId(), goalId);
    }

    @Transactional(readOnly = true)
    public String getCurrency(String token) {
        return settingsCurrency(requireUser(token).getId());
    }

    @Transactional
    public String updateCurrency(String token, String currencyCode) {
        AuthUser user = requireUser(token);
        String normalized = currencyCode.trim().toUpperCase();
        try {
            Currency.getInstance(normalized);
        } catch (IllegalArgumentException invalidCurrency) {
            throw new PersonalConflictException("Choose a supported ISO 4217 currency code.");
        }
        Integer accountCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_accounts WHERE user_id = ?
                """, Integer.class, user.getId());
        Integer transactionCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_transactions WHERE user_id = ?
                """, Integer.class, user.getId());
        Integer budgetCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_budgets WHERE user_id = ?
                """, Integer.class, user.getId());
        Integer goalCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_goals WHERE user_id = ?
                """, Integer.class, user.getId());
        Integer recurringCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_recurring_transactions WHERE user_id = ?
                """, Integer.class, user.getId());
        Integer reminderCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_reminders WHERE user_id = ?
                """, Integer.class, user.getId());
        if (((accountCount != null && accountCount > 0) ||
                (transactionCount != null && transactionCount > 0) ||
                (budgetCount != null && budgetCount > 0) ||
                (goalCount != null && goalCount > 0) ||
                (recurringCount != null && recurringCount > 0) ||
                (reminderCount != null && reminderCount > 0)) &&
                !normalized.equals(settingsCurrency(user.getId()))) {
            throw new PersonalConflictException("Currency cannot be changed after personal financial records are added.");
        }
        int updated = jdbc.update("""
                UPDATE charvix_one.personal_finance_settings SET currency_code = ? WHERE user_id = ?
                """, normalized, user.getId());
        if (updated == 0) {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_finance_settings (user_id, currency_code) VALUES (?, ?)
                    """, user.getId(), normalized);
        }
        return normalized;
    }

    private List<PersonalAccount> accounts(String userId) {
        return jdbc.query("""
                SELECT a.id, a.name, a.account_type, a.opening_balance,
                       CASE WHEN a.account_type = 'ASSET'
                         THEN a.opening_balance + COALESCE(SUM(CASE WHEN t.direction = 'INCOME' THEN t.amount ELSE -t.amount END), 0)
                         ELSE a.opening_balance + COALESCE(SUM(CASE WHEN t.direction = 'EXPENSE' THEN t.amount ELSE -t.amount END), 0)
                       END AS balance
                FROM charvix_one.personal_accounts a
                LEFT JOIN charvix_one.personal_transactions t
                  ON t.account_id = a.id AND t.user_id = a.user_id
                WHERE a.user_id = ? AND a.is_active = TRUE
                GROUP BY a.id
                ORDER BY a.name
                """, (row, n) -> new PersonalAccount(
                row.getString("id"), row.getString("name"), row.getString("account_type"),
                row.getBigDecimal("opening_balance"), row.getBigDecimal("balance")
        ), userId);
    }

    private List<ImportedPersonalTransaction> parsePersonalTransactionsCsv(String csv, String userId) {
        String content = csv.startsWith("\uFEFF") ? csv.substring(1) : csv;
        List<List<String>> records;
        try {
            records = parseCsvRecords(content);
        } catch (IllegalArgumentException invalidCsv) {
            throw new PersonalConflictException(invalidCsv.getMessage());
        }
        if (records.size() < 2) throw new PersonalConflictException("CSV must contain a header and at least one transaction.");
        if (records.size() > 1001) throw new PersonalConflictException("A personal CSV import can contain at most 1,000 transactions.");
        List<String> header = records.getFirst().stream().map(value -> value.trim().toLowerCase()).toList();
        if (header.stream().distinct().count() != header.size()) {
            throw new PersonalConflictException("CSV headers must be unique.");
        }
        int accountIndex = header.indexOf("account_id");
        int dateIndex = header.indexOf("transaction_date");
        int directionIndex = header.indexOf("direction");
        int amountIndex = header.indexOf("amount");
        int categoryIndex = header.indexOf("category");
        int descriptionIndex = header.indexOf("description");
        if (accountIndex < 0 || dateIndex < 0 || directionIndex < 0 || amountIndex < 0 ||
                categoryIndex < 0 || descriptionIndex < 0 || header.size() != 6) {
            throw new PersonalConflictException(
                    "CSV headers must contain account_id, transaction_date, direction, amount, category, and description."
            );
        }
        List<ImportedPersonalTransaction> imports = new ArrayList<>();
        for (int index = 1; index < records.size(); index++) {
            List<String> record = records.get(index);
            if (record.size() != header.size()) {
                throw new PersonalConflictException("CSV row " + (index + 1) + " has the wrong number of columns.");
            }
            String accountId = record.get(accountIndex).trim();
            String direction = record.get(directionIndex).trim().toUpperCase();
            String category = record.get(categoryIndex).trim();
            String description = record.get(descriptionIndex).trim();
            if (accountId.isEmpty() || category.isEmpty() || category.length() > 60 ||
                    description.isEmpty() || description.length() > 240 ||
                    (!direction.equals("INCOME") && !direction.equals("EXPENSE"))) {
                throw new PersonalConflictException("CSV row " + (index + 1) + " has invalid account or text values.");
            }
            Integer accountCount = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM charvix_one.personal_accounts
                    WHERE id = ? AND user_id = ? AND is_active = TRUE
                    """, Integer.class, accountId, userId);
            if (accountCount == null || accountCount != 1) {
                throw new PersonalConflictException("CSV row " + (index + 1) + " references an account outside your workspace.");
            }
            try {
                LocalDate transactionDate = LocalDate.parse(record.get(dateIndex).trim());
                BigDecimal amount = new BigDecimal(record.get(amountIndex).trim())
                        .setScale(4, RoundingMode.UNNECESSARY);
                if (transactionDate.isAfter(LocalDate.now()) || amount.signum() <= 0) {
                    throw new PersonalConflictException("CSV row " + (index + 1) + " has a future date or non-positive amount.");
                }
                imports.add(new ImportedPersonalTransaction(
                        accountId, transactionDate, direction, amount, category, description
                ));
            } catch (DateTimeParseException | NumberFormatException | ArithmeticException invalidValue) {
                throw new PersonalConflictException("CSV row " + (index + 1) + " has an invalid date or amount.");
            }
        }
        if (imports.size() > 1000) throw new PersonalConflictException("A personal CSV import can contain at most 1,000 transactions.");
        return imports;
    }

    private List<List<String>> parseCsvRecords(String csv) {
        List<List<String>> records = new ArrayList<>();
        List<String> record = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        boolean afterQuote = false;
        for (int index = 0; index < csv.length(); index++) {
            char current = csv.charAt(index);
            if (quoted) {
                if (current == '"' && index + 1 < csv.length() && csv.charAt(index + 1) == '"') {
                    field.append('"');
                    index++;
                } else if (current == '"') {
                    quoted = false;
                    afterQuote = true;
                } else {
                    field.append(current);
                }
            } else if (afterQuote) {
                if (current == ',') {
                    appendCsvRecordField(record, field);
                    afterQuote = false;
                } else if (current == '\n') {
                    appendCsvRecord(records, record, field);
                    afterQuote = false;
                } else if (current != '\r') {
                    throw new IllegalArgumentException("CSV contains invalid characters after a quoted field.");
                }
            } else if (current == '"') {
                if (!field.isEmpty()) throw new IllegalArgumentException("CSV contains an invalid quote.");
                quoted = true;
            } else if (current == ',') {
                appendCsvRecordField(record, field);
            } else if (current == '\n') {
                appendCsvRecord(records, record, field);
            } else if (current != '\r') {
                field.append(current);
            }
        }
        if (quoted) throw new IllegalArgumentException("CSV contains an unclosed quoted field.");
        if (!field.isEmpty() || !record.isEmpty() || afterQuote) appendCsvRecord(records, record, field);
        return records.stream().filter(row -> row.stream().anyMatch(value -> !value.isBlank())).toList();
    }

    private void appendCsvRecordField(List<String> record, StringBuilder field) {
        record.add(field.toString());
        field.setLength(0);
    }

    private void appendCsvRecord(List<List<String>> records, List<String> record, StringBuilder field) {
        appendCsvRecordField(record, field);
        records.add(List.copyOf(record));
        record.clear();
    }

    private String csvCell(String value) {
        String safe = value;
        String firstVisible = value.stripLeading();
        if (!firstVisible.isEmpty() && "=+-@\t\r".indexOf(firstVisible.charAt(0)) >= 0) safe = "'" + value;
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }

    private String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is unavailable.", impossible);
        }
    }

    private PersonalGoal findGoal(String userId, String goalId) {
        return jdbc.query("""
                SELECT id, name, target_amount, saved_amount, due_date
                FROM charvix_one.personal_goals WHERE id = ? AND user_id = ?
                """, (row, n) -> new PersonalGoal(
                row.getString("id"), row.getString("name"), row.getBigDecimal("target_amount"),
                row.getBigDecimal("saved_amount"), row.getObject("due_date", LocalDate.class)
        ), goalId, userId).stream().findFirst()
                .orElseThrow(() -> new PersonalConflictException("Savings goal not found."));
    }

    private void ensureSettings(String userId) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.personal_finance_settings WHERE user_id = ?
                """, Integer.class, userId);
        if (count == null || count == 0) {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_finance_settings (user_id, currency_code) VALUES (?, 'USD')
                    """, userId);
        }
    }

    private String settingsCurrency(String userId) {
        List<String> currencies = jdbc.query("""
                SELECT currency_code FROM charvix_one.personal_finance_settings WHERE user_id = ?
                """, (row, n) -> row.getString("currency_code"), userId);
        return currencies.isEmpty() ? "USD" : currencies.getFirst();
    }

    private List<PersonalRecurringTransaction> recurringTransactions(String userId) {
        return jdbc.query("""
                SELECT r.id, r.account_id, a.name AS account_name, r.next_run_date, r.direction,
                       r.amount, r.category, r.description, r.interval_months, r.is_active
                FROM charvix_one.personal_recurring_transactions r
                JOIN charvix_one.personal_accounts a
                  ON a.id = r.account_id AND a.user_id = r.user_id
                WHERE r.user_id = ?
                ORDER BY r.is_active DESC, r.next_run_date, r.created_at
                """, recurringTransactionMapper(), userId);
    }

    private org.springframework.jdbc.core.RowMapper<PersonalRecurringTransaction> recurringTransactionMapper() {
        return (row, n) -> new PersonalRecurringTransaction(
                row.getString("id"), row.getString("account_id"), row.getString("account_name"),
                row.getObject("next_run_date", LocalDate.class), row.getString("direction"),
                row.getBigDecimal("amount"), row.getString("category"), row.getString("description"),
                row.getInt("interval_months"), row.getBoolean("is_active")
        );
    }

    private PersonalRecurringTransaction findRecurringTransaction(String userId, String id) {
        return recurringTransactions(userId).stream().filter(row -> row.id().equals(id)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved recurring transaction could not be loaded."));
    }

    private int recurringAnchorDay(String userId, String id) {
        Integer day = jdbc.queryForObject("""
                SELECT anchor_day FROM charvix_one.personal_recurring_transactions
                WHERE id = ? AND user_id = ?
                """, Integer.class, id, userId);
        if (day == null) throw new IllegalStateException("Recurring transaction anchor day is missing.");
        return day;
    }

    private LocalDate nextMonthlyOccurrence(LocalDate date, int intervalMonths, int anchorDay) {
        YearMonth month = YearMonth.from(date).plusMonths(intervalMonths);
        return month.atDay(Math.min(anchorDay, month.lengthOfMonth()));
    }

    private List<PersonalReminder> reminders(String userId) {
        return jdbc.query("""
                SELECT id, title, due_date, completed_at
                FROM charvix_one.personal_reminders
                WHERE user_id = ?
                ORDER BY (completed_at IS NOT NULL), due_date, created_at
                """, (row, n) -> new PersonalReminder(
                row.getString("id"), row.getString("title"),
                row.getObject("due_date", LocalDate.class),
                row.getObject("completed_at", OffsetDateTime.class) != null
        ), userId);
    }

    private List<PersonalCard> cards(String userId) {
        return jdbc.query("""
                SELECT c.id, c.account_id, c.display_name, c.issuer, c.last_four, c.credit_limit,
                       c.statement_day, c.payment_due_day,
                       a.opening_balance + COALESCE(SUM(
                           CASE WHEN t.direction = 'EXPENSE' THEN t.amount ELSE -t.amount END
                       ), 0) AS outstanding_balance
                FROM charvix_one.personal_cards c
                JOIN charvix_one.personal_accounts a
                  ON a.id = c.account_id AND a.user_id = c.user_id
                LEFT JOIN charvix_one.personal_transactions t
                  ON t.account_id = a.id AND t.user_id = a.user_id
                WHERE c.user_id = ?
                GROUP BY c.id, a.id
                ORDER BY c.display_name
                """, (row, n) -> {
            BigDecimal creditLimit = row.getBigDecimal("credit_limit");
            BigDecimal outstanding = row.getBigDecimal("outstanding_balance");
            return new PersonalCard(
                    row.getString("id"), row.getString("account_id"), row.getString("display_name"),
                    row.getString("issuer"), row.getString("last_four"), creditLimit, outstanding,
                    creditLimit.subtract(outstanding), row.getInt("statement_day"), row.getInt("payment_due_day")
            );
        }, userId);
    }

    private List<PersonalLoan> loans(String userId) {
        Map<String, PersonalAccount> accountById = accounts(userId).stream()
                .collect(java.util.stream.Collectors.toMap(PersonalAccount::id, account -> account));
        return jdbc.query("""
                SELECT l.id, l.account_id, l.name, l.lender, l.original_principal,
                       l.annual_interest_rate, l.term_months, l.monthly_payment, l.next_payment_date,
                       l.closed_at, COUNT(p.id) AS payments_made,
                       COALESCE(SUM(p.interest_amount), 0) AS interest_paid
                FROM charvix_one.personal_loans l
                LEFT JOIN charvix_one.personal_loan_payments p
                  ON p.loan_id = l.id AND p.user_id = l.user_id
                WHERE l.user_id = ?
                GROUP BY l.id
                ORDER BY (l.closed_at IS NOT NULL), l.next_payment_date NULLS LAST, l.name
                """, (row, n) -> {
            PersonalAccount account = accountById.get(row.getString("account_id"));
            if (account == null) throw new IllegalStateException("Loan liability account could not be loaded.");
            return new PersonalLoan(
                    row.getString("id"), row.getString("account_id"), row.getString("name"),
                    row.getString("lender"), row.getBigDecimal("original_principal"),
                    row.getBigDecimal("annual_interest_rate"), row.getInt("term_months"),
                    row.getBigDecimal("monthly_payment"), account.balance(),
                    row.getBigDecimal("interest_paid"), row.getObject("next_payment_date", LocalDate.class),
                    row.getLong("payments_made"), row.getObject("closed_at", OffsetDateTime.class) != null
            );
        }, userId);
    }

    private BigDecimal calculateLoanPayment(BigDecimal principal, BigDecimal annualRate, int termMonths) {
        BigDecimal monthlyRate = annualRate.divide(new BigDecimal("1200"), 16, RoundingMode.HALF_UP);
        if (monthlyRate.signum() == 0) {
            return principal.divide(BigDecimal.valueOf(termMonths), 4, RoundingMode.HALF_UP);
        }
        MathContext precision = MathContext.DECIMAL128;
        BigDecimal factor = BigDecimal.ONE.add(monthlyRate).pow(termMonths, precision);
        return principal.multiply(monthlyRate, precision).multiply(factor, precision)
                .divide(factor.subtract(BigDecimal.ONE), precision)
                .setScale(4, RoundingMode.HALF_UP);
    }

    private PersonalLoan findLoan(String userId, String loanId) {
        return loans(userId).stream().filter(loan -> loan.id().equals(loanId)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved personal loan could not be loaded."));
    }

    private PersonalReminder findReminder(String userId, String reminderId) {
        return reminders(userId).stream().filter(row -> row.id().equals(reminderId)).findFirst()
                .orElseThrow(() -> new PersonalConflictException("Reminder not found."));
    }

    private AuthUser requireUser(String token) {
        return auth.findSessionUser(token).orElseThrow(PersonalUnauthenticatedException::new);
    }

    private void audit(String userId, String type, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.personal_audit_events (id, user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, UUID.randomUUID().toString(), userId, type, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record personal finance audit details.", impossible);
        }
    }

    private BigDecimal money(BigDecimal value) {
        return value.setScale(4, RoundingMode.HALF_UP);
    }

    public record PersonalOverview(
            String currencyCode, BigDecimal assets, BigDecimal liabilities, BigDecimal netWorth,
            BigDecimal monthIncome, BigDecimal monthExpenses, int accountCount
    ) {}
    public record PersonalAccount(String id, String name, String accountType, BigDecimal openingBalance, BigDecimal balance) {}
    public record PersonalTransaction(
            String id, String accountId, String accountName, LocalDate transactionDate,
            String direction, BigDecimal amount, String category, String description
    ) {}
    public record PersonalBudget(
            String id, LocalDate monthStart, String category, BigDecimal limitAmount,
            BigDecimal spent, BigDecimal remaining
    ) {}
    public record PersonalGoal(String id, String name, BigDecimal targetAmount, BigDecimal savedAmount, LocalDate dueDate) {}
    public record PersonalRecurringTransaction(
            String id, String accountId, String accountName, LocalDate nextRunDate,
            String direction, BigDecimal amount, String category, String description,
            int intervalMonths, boolean active
    ) {}
    public record PersonalReminder(String id, String title, LocalDate dueDate, boolean completed) {}
    public record PersonalCard(
            String id, String accountId, String displayName, String issuer, String lastFour,
            BigDecimal creditLimit, BigDecimal outstandingBalance, BigDecimal availableCredit,
            int statementDay, int paymentDueDay
    ) {}
    public record PersonalLoan(
            String id, String accountId, String name, String lender, BigDecimal originalPrincipal,
            BigDecimal annualInterestRate, int termMonths, BigDecimal monthlyPayment,
            BigDecimal outstandingPrincipal, BigDecimal interestPaid, LocalDate nextPaymentDate,
            long paymentsMade, boolean closed
    ) {}
    public record PersonalImportSummary(int importedCount, boolean duplicateFile) {}
    public record CreateAccountRequest(String name, String accountType, BigDecimal openingBalance) {}
    public record CreateTransactionRequest(
            String accountId, LocalDate transactionDate, String direction,
            BigDecimal amount, String category, String description
    ) {}
    public record CreateBudgetRequest(LocalDate monthStart, String category, BigDecimal limitAmount) {}
    public record CreateGoalRequest(String name, BigDecimal targetAmount, BigDecimal savedAmount, LocalDate dueDate) {}
    public record UpdateGoalRequest(BigDecimal savedAmount) {}
    public record CreateRecurringTransactionRequest(
            String accountId, LocalDate startDate, String direction, BigDecimal amount,
            String category, String description, int intervalMonths
    ) {}
    public record CreateReminderRequest(String title, LocalDate dueDate) {}
    public record CreatePersonalCardRequest(
            String displayName, String issuer, String lastFour, BigDecimal creditLimit,
            int statementDay, int paymentDueDay
    ) {}
    public record CreatePersonalLoanRequest(
            String name, String lender, BigDecimal principal, BigDecimal annualInterestRate,
            int termMonths, LocalDate firstPaymentDate, String proceedsAccountId
    ) {}
    public record RecordPersonalLoanPaymentRequest(String paymentAccountId) {}
    private record LoanSchedule(
            String id, String accountId, String name, BigDecimal annualInterestRate,
            BigDecimal monthlyPayment, LocalDate nextPaymentDate, int anchorDay, boolean closed
    ) {}
    private record ImportedPersonalTransaction(
            String accountId, LocalDate transactionDate, String direction, BigDecimal amount,
            String category, String description
    ) {}

    public static class PersonalUnauthenticatedException extends RuntimeException {}
    public static class PersonalConflictException extends RuntimeException {
        public PersonalConflictException(String message) { super(message); }
    }
}
