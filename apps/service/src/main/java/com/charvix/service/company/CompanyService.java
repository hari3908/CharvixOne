package com.charvix.service.company;

import com.charvix.service.accounting.AccountingService;
import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class CompanyService {
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final AccountingService accountingService;
    private final ObjectMapper objectMapper;

    public CompanyService(
            JdbcTemplate jdbc,
            AuthService authService,
            AccountingService accountingService,
            ObjectMapper objectMapper
    ) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.accountingService = accountingService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<CompanySummary> listForSession(String sessionToken) {
        AuthUser user = requireUser(sessionToken);
        return jdbc.query("""
                SELECT c.id, c.name, c.currency_code, b.name AS branch_name,
                       fy.name AS financial_year_name, fy.starts_on, fy.ends_on, m.role
                FROM charvix_one.company_memberships m
                JOIN charvix_one.companies c ON c.id = m.company_id
                LEFT JOIN charvix_one.branches b
                  ON b.company_id = c.id AND b.is_head_office = TRUE
                LEFT JOIN charvix_one.financial_years fy
                  ON fy.company_id = c.id AND fy.status = 'active'
                WHERE m.user_id = ? AND m.status = 'active'
                ORDER BY c.created_at ASC, fy.starts_on DESC
                """,
                (result, rowNumber) -> new CompanySummary(
                        result.getString("id"),
                        result.getString("name"),
                        result.getString("currency_code").trim(),
                        result.getString("branch_name"),
                        result.getString("financial_year_name"),
                        result.getObject("starts_on", LocalDate.class),
                        result.getObject("ends_on", LocalDate.class),
                        result.getString("role")
                ),
                user.getId()
        );
    }

    @Transactional
    public CompanySummary create(String sessionToken, CreateCompanyRequest request) {
        AuthUser user = requireUser(sessionToken);
        String companyId = UUID.randomUUID().toString();
        String branchId = UUID.randomUUID().toString();
        String financialYearId = UUID.randomUUID().toString();
        LocalDate endsOn = request.financialYearStart().plusYears(1).minusDays(1);
        int endingYear = endsOn.getYear();
        String financialYearName = "FY " + request.financialYearStart().getYear() + "-" + endingYear;

        jdbc.update("""
                INSERT INTO charvix_one.companies (id, name, currency_code, created_by)
                VALUES (?, ?, ?, ?)
                """,
                companyId, request.companyName().trim(), request.currencyCode(), user.getId()
        );
        jdbc.update("""
                INSERT INTO charvix_one.branches (id, company_id, name, code, is_head_office)
                VALUES (?, ?, ?, 'MAIN', TRUE)
                """,
                branchId, companyId, request.branchName().trim()
        );
        jdbc.update("""
                INSERT INTO charvix_one.financial_years
                    (id, company_id, name, starts_on, ends_on, status)
                VALUES (?, ?, ?, ?, ?, 'active')
                """,
                financialYearId, companyId, financialYearName, request.financialYearStart(), endsOn
        );
        jdbc.update("""
                INSERT INTO charvix_one.company_memberships (id, company_id, user_id, role, status)
                VALUES (?, ?, ?, 'OWNER', 'active')
                """,
                UUID.randomUUID().toString(), companyId, user.getId()
        );
        accountingService.initializeChart(companyId, user.getId());
        jdbc.update("""
                INSERT INTO charvix_one.audit_events
                    (company_id, actor_user_id, event_type, details)
                VALUES (?, ?, 'company.created', ?)
                """,
                companyId, user.getId(), auditDetails(request, branchId, financialYearId)
        );

        return new CompanySummary(
                companyId,
                request.companyName().trim(),
                request.currencyCode(),
                request.branchName().trim(),
                financialYearName,
                request.financialYearStart(),
                endsOn,
                "OWNER"
        );
    }

    private AuthUser requireUser(String sessionToken) {
        return authService.findSessionUser(sessionToken)
                .orElseThrow(CompanyService::unauthenticated);
    }

    private String auditDetails(CreateCompanyRequest request, String branchId, String financialYearId) {
        try {
            return objectMapper.writeValueAsString(Map.of(
                    "companyName", request.companyName().trim(),
                    "branchId", branchId,
                    "financialYearId", financialYearId
            ));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record company audit details", impossible);
        }
    }

    private static UnauthenticatedException unauthenticated() {
        return new UnauthenticatedException();
    }

    public record CreateCompanyRequest(
            String companyName,
            String branchName,
            String currencyCode,
            LocalDate financialYearStart
    ) {
    }

    public record CompanySummary(
            String id,
            String name,
            String currencyCode,
            String branchName,
            String financialYearName,
            LocalDate financialYearStart,
            LocalDate financialYearEnd,
            String role
    ) {
    }

    public static class UnauthenticatedException extends RuntimeException {
    }
}
