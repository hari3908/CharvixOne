package com.charvix.service.budgets;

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
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class BudgetService {
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public BudgetService(JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<BudgetPlanSummary> list(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        List<BudgetLineSource> rows = jdbc.query("""
                SELECT p.id, p.name, fy.id AS financial_year_id, fy.name AS financial_year_name,
                       l.account_id, a.code AS account_code, a.name AS account_name,
                       a.account_type, l.period_start, l.amount
                FROM charvix_one.budget_plans p
                JOIN charvix_one.financial_years fy
                  ON fy.id = p.financial_year_id AND fy.company_id = p.company_id
                JOIN charvix_one.budget_lines l
                  ON l.budget_plan_id = p.id AND l.company_id = p.company_id
                JOIN charvix_one.accounts a
                  ON a.id = l.account_id AND a.company_id = l.company_id
                WHERE p.company_id = ?
                ORDER BY fy.starts_on DESC, p.name, l.period_start, a.code
                """,
                (result, row) -> new BudgetLineSource(
                        result.getString("id"),
                        result.getString("name"),
                        result.getString("financial_year_id"),
                        result.getString("financial_year_name"),
                        result.getString("account_id"),
                        result.getString("account_code"),
                        result.getString("account_name"),
                        result.getString("account_type"),
                        result.getObject("period_start", LocalDate.class),
                        result.getBigDecimal("amount")
                ),
                companyId
        );

        Map<String, BudgetPlanBuilder> plans = new LinkedHashMap<>();
        for (BudgetLineSource row : rows) {
            BudgetPlanBuilder plan = plans.computeIfAbsent(row.id(), ignored -> new BudgetPlanBuilder(
                    row.id(), row.name(), row.financialYearId(), row.financialYearName(), new ArrayList<>()
            ));
            BigDecimal actualAmount = actualAmount(companyId, row.accountId(), row.accountType(), row.periodStart());
            BigDecimal variance = row.accountType().equals("EXPENSE")
                    ? row.amount().subtract(actualAmount)
                    : actualAmount.subtract(row.amount());
            plan.lines().add(new BudgetLineSummary(
                    row.accountId(), row.accountCode(), row.accountName(), row.accountType(),
                    row.periodStart(), row.amount(), actualAmount, variance
            ));
        }
        return plans.values().stream()
                .map(plan -> new BudgetPlanSummary(
                        plan.id(), plan.name(), plan.financialYearId(), plan.financialYearName(), plan.lines()
                ))
                .toList();
    }

    @Transactional
    public BudgetPlanSummary create(String sessionToken, String companyId, CreateBudgetRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String name = request.name().trim();
        if (name.isEmpty()) throw new BudgetConflictException("Budget name is required.");
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        validateLines(companyId, year, request.lines());

        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.budget_plans (id, company_id, financial_year_id, name, created_by)
                    VALUES (?, ?, ?, ?, ?)
                    """, id, companyId, year.id(), name, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw duplicateNameConflict();
        }
        insertLines(id, companyId, request.lines());
        writeAudit(companyId, user.getId(), "budget.created",
                Map.of("budgetId", id, "name", name, "lineCount", request.lines().size()));
        return findPlan(sessionToken, companyId, id);
    }

    @Transactional
    public BudgetPlanSummary update(
            String sessionToken, String companyId, String budgetId, CreateBudgetRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        String name = request.name().trim();
        if (name.isEmpty()) throw new BudgetConflictException("Budget name is required.");
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        List<String> matchingPlans = jdbc.query("""
                SELECT id FROM charvix_one.budget_plans
                WHERE id = ? AND company_id = ? AND financial_year_id = ?
                FOR UPDATE
                """, (result, row) -> result.getString("id"), budgetId, companyId, year.id());
        if (matchingPlans.isEmpty()) {
            throw new BudgetConflictException("The budget was not found in the active financial year.");
        }
        validateLines(companyId, year, request.lines());
        try {
            jdbc.update("""
                    UPDATE charvix_one.budget_plans SET name = ?
                    WHERE id = ? AND company_id = ?
                    """, name, budgetId, companyId);
        } catch (DuplicateKeyException duplicate) {
            throw duplicateNameConflict();
        }
        jdbc.update("""
                DELETE FROM charvix_one.budget_lines WHERE budget_plan_id = ? AND company_id = ?
                """, budgetId, companyId);
        insertLines(budgetId, companyId, request.lines());
        writeAudit(companyId, user.getId(), "budget.updated",
                Map.of("budgetId", budgetId, "name", name, "lineCount", request.lines().size()));
        return findPlan(sessionToken, companyId, budgetId);
    }

    private void validateLines(String companyId, FinancialYear year, List<CreateBudgetLine> lines) {
        Set<String> uniqueLines = new HashSet<>();
        for (CreateBudgetLine line : lines) {
            LocalDate periodStart = line.periodStart();
            if (!periodStart.equals(periodStart.withDayOfMonth(1)) ||
                    periodStart.isBefore(year.startsOn()) || periodStart.isAfter(year.endsOn())) {
                throw new BudgetConflictException("Budget months must start on the first day of a month within the active financial year.");
            }
            String key = line.accountId() + ":" + periodStart;
            if (!uniqueLines.add(key)) {
                throw new BudgetConflictException("A budget can only have one amount per account and month.");
            }
            Integer validAccount = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM charvix_one.accounts
                    WHERE id = ? AND company_id = ? AND is_active = TRUE
                      AND account_type IN ('REVENUE', 'EXPENSE')
                    """, Integer.class, line.accountId(), companyId);
            if (validAccount == null || validAccount != 1) {
                throw new BudgetConflictException("Choose active revenue or expense accounts from this company.");
            }
            if (line.amount().signum() < 0) {
                throw new BudgetConflictException("Budget amounts cannot be negative.");
            }
        }
    }

    private void insertLines(String budgetId, String companyId, List<CreateBudgetLine> lines) {
        for (CreateBudgetLine line : lines) {
            jdbc.update("""
                    INSERT INTO charvix_one.budget_lines
                        (id, budget_plan_id, company_id, account_id, period_start, amount)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(), budgetId, companyId, line.accountId(),
                    line.periodStart(), line.amount()
            );
        }
    }

    private BudgetPlanSummary findPlan(String sessionToken, String companyId, String budgetId) {
        return list(sessionToken, companyId).stream()
                .filter(plan -> plan.id().equals(budgetId))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved budget was not available after saving."));
    }

    private static BudgetConflictException duplicateNameConflict() {
        return new BudgetConflictException("A budget with that name already exists for the active financial year.");
    }

    private BigDecimal actualAmount(String companyId, String accountId, String accountType, LocalDate periodStart) {
        BigDecimal amount = jdbc.queryForObject("""
                SELECT COALESCE(SUM(CASE
                    WHEN ? = 'REVENUE' THEN jl.credit - jl.debit
                    ELSE jl.debit - jl.credit
                END), 0)
                FROM charvix_one.journal_lines jl
                JOIN charvix_one.journal_entries je
                  ON je.id = jl.journal_entry_id AND je.company_id = jl.company_id
                WHERE jl.company_id = ? AND jl.account_id = ?
                  AND je.status = 'POSTED'
                  AND je.entry_date >= ? AND je.entry_date < ?
                """,
                BigDecimal.class,
                accountType, companyId, accountId, periodStart, periodStart.plusMonths(1)
        );
        return amount == null ? BigDecimal.ZERO : amount;
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(UnauthenticatedException::new);
        Integer membership = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (membership == null || membership != 1) throw new BudgetAccessDeniedException();
        return user;
    }

    private void lockCompany(String companyId) {
        jdbc.queryForObject(
                "SELECT id FROM charvix_one.companies WHERE id = ? FOR UPDATE",
                String.class,
                companyId
        );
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
        if (years.size() != 1) throw new BudgetConflictException("An active financial year is required.");
        return years.getFirst();
    }

    private void writeAudit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record budget audit details.", impossible);
        }
    }

    private record FinancialYear(String id, String name, LocalDate startsOn, LocalDate endsOn) {}
    private record BudgetLineSource(
            String id, String name, String financialYearId, String financialYearName,
            String accountId, String accountCode, String accountName, String accountType,
            LocalDate periodStart, BigDecimal amount
    ) {}
    private record BudgetPlanBuilder(
            String id, String name, String financialYearId, String financialYearName, List<BudgetLineSummary> lines
    ) {}

    public record CreateBudgetRequest(String name, List<CreateBudgetLine> lines) {}
    public record CreateBudgetLine(String accountId, LocalDate periodStart, BigDecimal amount) {}
    public record BudgetPlanSummary(
            String id, String name, String financialYearId, String financialYearName, List<BudgetLineSummary> lines
    ) {}
    public record BudgetLineSummary(
            String accountId, String accountCode, String accountName, String accountType, LocalDate periodStart,
            BigDecimal budgetAmount, BigDecimal actualAmount, BigDecimal variance
    ) {}

    public static class UnauthenticatedException extends RuntimeException {}
    public static class BudgetAccessDeniedException extends RuntimeException {}
    public static class BudgetConflictException extends RuntimeException {
        public BudgetConflictException(String message) { super(message); }
    }
}
