package com.charvix.service.payroll;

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
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class PayrollService {
    private final JdbcTemplate jdbc;
    private final AuthService auth;
    private final ObjectMapper objectMapper;

    public PayrollService(JdbcTemplate jdbc, AuthService auth, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.auth = auth;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<EmployeeSummary> employees(String token, String companyId) {
        requireMembership(token, companyId);
        return jdbc.query("""
                SELECT e.id, e.employee_code, e.name, e.monthly_gross_pay, e.cost_centre_id,
                       c.code AS cost_centre_code, c.name AS cost_centre_name, e.is_active
                FROM charvix_one.employees e
                LEFT JOIN charvix_one.cost_centres c
                  ON c.id = e.cost_centre_id AND c.company_id = e.company_id
                WHERE e.company_id = ? ORDER BY e.employee_code
                """, (row, n) -> new EmployeeSummary(
                row.getString("id"), row.getString("employee_code"), row.getString("name"),
                row.getBigDecimal("monthly_gross_pay"), row.getString("cost_centre_id"),
                row.getString("cost_centre_code"), row.getString("cost_centre_name"), row.getBoolean("is_active")
        ), companyId);
    }

    @Transactional
    public EmployeeSummary createEmployee(
            String token, String companyId, String code, String name, BigDecimal monthlyGrossPay, String costCentreId
    ) {
        AuthUser user = requireMembership(token, companyId);
        String normalizedCode = code.trim().toUpperCase();
        String normalizedName = name.trim();
        BigDecimal grossPay = money(monthlyGrossPay);
        if (normalizedCode.isEmpty() || normalizedName.isEmpty() || grossPay.signum() <= 0) {
            throw new ConflictException("Employee code, name, and a positive monthly gross pay are required.");
        }
        if (costCentreId != null && !costCentreId.isBlank()) {
            Integer valid = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM charvix_one.cost_centres
                    WHERE id = ? AND company_id = ? AND is_active = TRUE
                    """, Integer.class, costCentreId, companyId);
            if (valid == null || valid != 1) throw new ConflictException("Choose an active company cost centre.");
        } else {
            costCentreId = null;
        }
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.employees
                        (id, company_id, employee_code, name, monthly_gross_pay, cost_centre_id, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, id, companyId, normalizedCode, normalizedName, grossPay, costCentreId, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new ConflictException("An employee with that code already exists.");
        }
        audit(companyId, user.getId(), "payroll.employee-created", Map.of(
                "employeeId", id, "employeeCode", normalizedCode
        ));
        return employees(token, companyId).stream().filter(employee -> employee.id().equals(id))
                .findFirst().orElseThrow(() -> new IllegalStateException("Saved employee could not be loaded."));
    }

    @Transactional(readOnly = true)
    public List<PayrollRunSummary> runs(String token, String companyId) {
        requireMembership(token, companyId);
        List<RunSource> rows = jdbc.query("""
                SELECT r.id, r.reference, r.run_date, r.gross_total, r.deduction_total, r.net_total,
                       r.status, r.payroll_journal_id, r.payment_journal_id, COUNT(l.id) AS employee_count
                FROM charvix_one.payroll_runs r
                JOIN charvix_one.payroll_run_lines l
                  ON l.payroll_run_id = r.id AND l.company_id = r.company_id
                WHERE r.company_id = ?
                GROUP BY r.id ORDER BY r.run_date DESC, r.created_at DESC
                """, (row, n) -> new RunSource(
                row.getString("id"), row.getString("reference"), row.getObject("run_date", LocalDate.class),
                row.getBigDecimal("gross_total"), row.getBigDecimal("deduction_total"), row.getBigDecimal("net_total"),
                row.getString("status"), row.getString("payroll_journal_id"), row.getString("payment_journal_id"),
                row.getInt("employee_count")
        ), companyId);
        return rows.stream().map(source -> new PayrollRunSummary(
                source.id(), source.reference(), source.runDate(), source.grossTotal(), source.deductionTotal(),
                source.netTotal(), source.status(), source.payrollJournalId(), source.paymentJournalId(),
                source.employeeCount()
        )).toList();
    }

    @Transactional
    public PayrollRunSummary createRun(String token, String companyId, CreateRunRequest request) {
        AuthUser user = requireMembership(token, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        String reference = request.reference().trim().toUpperCase();
        if (reference.isEmpty()) throw new ConflictException("Payroll reference is required.");
        if (request.runDate().isBefore(year.startsOn()) || request.runDate().isAfter(year.endsOn())) {
            throw new ConflictException("Payroll date must fall within the active financial year.");
        }
        requireAccount(companyId, request.payrollExpenseAccountId(), "EXPENSE", "Choose an active payroll expense account.");
        requireAccount(companyId, request.withholdingLiabilityAccountId(), "LIABILITY",
                "Choose an active liability account for user-entered deductions.");
        requireAccount(companyId, request.wagesPayableAccountId(), "LIABILITY", "Choose an active wages payable account.");
        if (request.withholdingLiabilityAccountId().equals(request.wagesPayableAccountId())) {
            throw new ConflictException("Withholding liability and wages payable accounts must be different.");
        }

        BigDecimal grossTotal = BigDecimal.ZERO;
        BigDecimal deductionTotal = BigDecimal.ZERO;
        BigDecimal netTotal = BigDecimal.ZERO;
        Set<String> employeesSeen = new HashSet<>();
        List<PayrollLine> lines = new ArrayList<>();
        for (CreateRunLine line : request.lines()) {
            if (!employeesSeen.add(line.employeeId())) throw new ConflictException("An employee can only appear once in a payroll run.");
            BigDecimal gross = money(line.grossPay());
            BigDecimal deductions = money(line.deductions());
            BigDecimal net = gross.subtract(deductions).setScale(4, RoundingMode.HALF_UP);
            if (gross.signum() <= 0 || deductions.signum() < 0 || net.signum() <= 0) {
                throw new ConflictException("Each employee needs positive gross pay and deductions below gross pay.");
            }
            List<EmployeeSource> employeeRows = jdbc.query("""
                    SELECT id, employee_code, name, cost_centre_id FROM charvix_one.employees
                    WHERE id = ? AND company_id = ? AND is_active = TRUE
                    """, (row, n) -> new EmployeeSource(
                    row.getString("id"), row.getString("employee_code"), row.getString("name"),
                    row.getString("cost_centre_id")
            ), line.employeeId(), companyId);
            if (employeeRows.isEmpty()) throw new ConflictException("Choose active employees from this company.");
            EmployeeSource employee = employeeRows.getFirst();
            lines.add(new PayrollLine(employee, gross, deductions, net));
            grossTotal = grossTotal.add(gross);
            deductionTotal = deductionTotal.add(deductions);
            netTotal = netTotal.add(net);
        }
        if (lines.isEmpty()) throw new ConflictException("Add at least one employee to the payroll run.");

        String runId = UUID.randomUUID().toString();
        String payrollJournalId = UUID.randomUUID().toString();
        insertPayrollJournal(
                companyId, year, user.getId(), payrollJournalId, reference, request.runDate(),
                request.payrollExpenseAccountId(), request.withholdingLiabilityAccountId(),
                request.wagesPayableAccountId(), grossTotal, deductionTotal, netTotal, lines
        );
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.payroll_runs
                        (id, company_id, financial_year_id, reference, run_date, gross_total, deduction_total,
                         net_total, payroll_expense_account_id, withholding_liability_account_id,
                         wages_payable_account_id, payroll_journal_id, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, runId, companyId, year.id(), reference, request.runDate(), grossTotal, deductionTotal,
                    netTotal, request.payrollExpenseAccountId(), request.withholdingLiabilityAccountId(),
                    request.wagesPayableAccountId(), payrollJournalId, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new ConflictException("A payroll run with that reference already exists.");
        }
        for (PayrollLine line : lines) {
            jdbc.update("""
                    INSERT INTO charvix_one.payroll_run_lines
                        (id, company_id, payroll_run_id, employee_id, cost_centre_id, gross_pay, deductions, net_pay)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, UUID.randomUUID().toString(), companyId, runId, line.employee().id(),
                    line.employee().costCentreId(), line.gross(), line.deductions(), line.net());
        }
        audit(companyId, user.getId(), "payroll.run-posted", Map.of(
                "payrollRunId", runId, "reference", reference, "grossTotal", grossTotal,
                "deductionTotal", deductionTotal, "netTotal", netTotal, "journalId", payrollJournalId
        ));
        return findRun(token, companyId, runId);
    }

    @Transactional
    public PayrollRunSummary payRun(
            String token, String companyId, String runId, LocalDate paymentDate, String fundingAccountId
    ) {
        AuthUser user = requireMembership(token, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        if (paymentDate.isBefore(year.startsOn()) || paymentDate.isAfter(year.endsOn())) {
            throw new ConflictException("Payment date must fall within the active financial year.");
        }
        List<PayableRun> runs = jdbc.query("""
                SELECT id, reference, net_total, wages_payable_account_id, status
                FROM charvix_one.payroll_runs
                WHERE id = ? AND company_id = ? FOR UPDATE
                """, (row, n) -> new PayableRun(
                row.getString("id"), row.getString("reference"), row.getBigDecimal("net_total"),
                row.getString("wages_payable_account_id"), row.getString("status")
        ), runId, companyId);
        if (runs.isEmpty()) throw new ConflictException("Payroll run not found.");
        PayableRun run = runs.getFirst();
        if (!run.status().equals("UNPAID")) throw new ConflictException("This payroll run has already been paid.");
        Integer fundingAccountCount = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND is_active = TRUE
                  AND account_type = 'ASSET' AND is_cash_bank = TRUE
                """, Integer.class, fundingAccountId, companyId);
        if (fundingAccountCount == null || fundingAccountCount != 1) {
            throw new ConflictException("Choose an active cash or bank account for payroll payment.");
        }
        String reference = "PAY-" + run.id().substring(0, 8).toUpperCase();
        String paymentJournalId = UUID.randomUUID().toString();
        insertSimpleJournal(companyId, year, user.getId(), paymentJournalId, reference, paymentDate,
                "Payment for payroll " + run.reference(), run.wagesPayableAccountId(), fundingAccountId, run.netTotal());
        jdbc.update("""
                UPDATE charvix_one.payroll_runs
                SET status = 'PAID', payment_journal_id = ?
                WHERE id = ? AND company_id = ? AND status = 'UNPAID'
                """, paymentJournalId, run.id(), companyId);
        audit(companyId, user.getId(), "payroll.run-paid", Map.of(
                "payrollRunId", run.id(), "paymentJournalId", paymentJournalId, "amount", run.netTotal()
        ));
        return findRun(token, companyId, runId);
    }

    private void insertPayrollJournal(
            String companyId, FinancialYear year, String userId, String journalId, String reference,
            LocalDate runDate, String expenseId, String withholdingId, String payableId,
            BigDecimal gross, BigDecimal deductions, BigDecimal net, List<PayrollLine> lines
    ) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_entries
                        (id, company_id, financial_year_id, reference, entry_date, description, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, journalId, companyId, year.id(), "PAY-" + reference, runDate,
                    "Payroll run " + reference, userId);
        } catch (DuplicateKeyException duplicate) {
            throw new ConflictException("A journal with this payroll reference already exists.");
        }
        for (PayrollLine line : lines) {
            insertJournalLine(companyId, journalId, expenseId, "Gross pay · " + line.employee().employeeCode(),
                    line.gross(), BigDecimal.ZERO, line.employee().costCentreId(), null);
        }
        if (deductions.signum() > 0) {
            insertJournalLine(companyId, journalId, withholdingId, "User-entered payroll deductions",
                    BigDecimal.ZERO, deductions, null, null);
        }
        insertJournalLine(companyId, journalId, payableId, "Net wages payable",
                BigDecimal.ZERO, net, null, null);
    }

    private void insertSimpleJournal(
            String companyId, FinancialYear year, String userId, String journalId, String reference,
            LocalDate date, String description, String debitAccount, String creditAccount, BigDecimal amount
    ) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_entries
                        (id, company_id, financial_year_id, reference, entry_date, description, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, journalId, companyId, year.id(), reference, date, description, userId);
        } catch (DuplicateKeyException duplicate) {
            throw new ConflictException("A payroll payment journal already exists.");
        }
        insertJournalLine(companyId, journalId, debitAccount, "Net wages payment", amount, BigDecimal.ZERO, null, null);
        insertJournalLine(companyId, journalId, creditAccount, "Payroll funding", BigDecimal.ZERO, amount, null, null);
    }

    private void insertJournalLine(
            String companyId, String journalId, String accountId, String description,
            BigDecimal debit, BigDecimal credit, String costCentreId, String projectId
    ) {
        jdbc.update("""
                INSERT INTO charvix_one.journal_lines
                    (id, company_id, journal_entry_id, account_id, description, debit, credit, cost_centre_id, project_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID().toString(), companyId, journalId, accountId, description,
                debit, credit, costCentreId, projectId);
    }

    private PayrollRunSummary findRun(String token, String companyId, String runId) {
        return runs(token, companyId).stream().filter(run -> run.id().equals(runId)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved payroll run could not be loaded."));
    }

    private void requireAccount(String companyId, String accountId, String type, String message) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = ? AND is_active = TRUE
                """, Integer.class, accountId, companyId, type);
        if (count == null || count != 1) throw new ConflictException(message);
    }

    private AuthUser requireMembership(String token, String companyId) {
        AuthUser user = auth.findSessionUser(token).orElseThrow(UnauthenticatedException::new);
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (count == null || count != 1) throw new AccessDeniedException();
        return user;
    }

    private void lockCompany(String companyId) {
        jdbc.queryForObject("SELECT id FROM charvix_one.companies WHERE id = ? FOR UPDATE", String.class, companyId);
    }

    private FinancialYear activeYear(String companyId) {
        List<FinancialYear> years = jdbc.query("""
                SELECT id, starts_on, ends_on FROM charvix_one.financial_years
                WHERE company_id = ? AND status = 'active'
                """, (row, n) -> new FinancialYear(
                row.getString("id"), row.getObject("starts_on", LocalDate.class),
                row.getObject("ends_on", LocalDate.class)
        ), companyId);
        if (years.size() != 1) throw new ConflictException("An active financial year is required.");
        return years.getFirst();
    }

    private BigDecimal money(BigDecimal value) {
        return value.setScale(4, RoundingMode.HALF_UP);
    }

    private void audit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record payroll audit details.", impossible);
        }
    }

    public record EmployeeSummary(
            String id, String code, String name, BigDecimal monthlyGrossPay,
            String costCentreId, String costCentreCode, String costCentreName, boolean active
    ) {}
    public record CreateRunRequest(
            String reference, LocalDate runDate, String payrollExpenseAccountId,
            String withholdingLiabilityAccountId, String wagesPayableAccountId, List<CreateRunLine> lines
    ) {}
    public record CreateRunLine(String employeeId, BigDecimal grossPay, BigDecimal deductions) {}
    public record PayrollRunSummary(
            String id, String reference, LocalDate runDate, BigDecimal grossTotal,
            BigDecimal deductionTotal, BigDecimal netTotal, String status,
            String payrollJournalId, String paymentJournalId, int employeeCount
    ) {}
    private record EmployeeSource(String id, String employeeCode, String name, String costCentreId) {}
    private record PayrollLine(EmployeeSource employee, BigDecimal gross, BigDecimal deductions, BigDecimal net) {}
    private record FinancialYear(String id, LocalDate startsOn, LocalDate endsOn) {}
    private record RunSource(
            String id, String reference, LocalDate runDate, BigDecimal grossTotal, BigDecimal deductionTotal,
            BigDecimal netTotal, String status, String payrollJournalId, String paymentJournalId, int employeeCount
    ) {}
    private record PayableRun(
            String id, String reference, BigDecimal netTotal, String wagesPayableAccountId, String status
    ) {}
    public static class UnauthenticatedException extends RuntimeException {}
    public static class AccessDeniedException extends RuntimeException {}
    public static class ConflictException extends RuntimeException {
        public ConflictException(String message) { super(message); }
    }
}
