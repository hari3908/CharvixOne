package com.charvix.service.projects;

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
public class ProjectAccountingService {
    private final JdbcTemplate jdbc;
    private final AuthService auth;
    private final ObjectMapper objectMapper;

    public ProjectAccountingService(JdbcTemplate jdbc, AuthService auth, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.auth = auth;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<CostCentre> costCentres(String token, String companyId) {
        requireMembership(token, companyId);
        return jdbc.query("""
                SELECT id, code, name, is_active FROM charvix_one.cost_centres
                WHERE company_id = ? ORDER BY code
                """, (row, n) -> new CostCentre(
                row.getString("id"), row.getString("code"), row.getString("name"), row.getBoolean("is_active")
        ), companyId);
    }

    @Transactional
    public CostCentre createCostCentre(String token, String companyId, String code, String name) {
        AuthUser user = requireMembership(token, companyId);
        String normalizedCode = code.trim().toUpperCase();
        String normalizedName = name.trim();
        if (normalizedCode.isEmpty() || normalizedName.isEmpty()) throw new ConflictException("Code and name are required.");
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.cost_centres (id, company_id, code, name, created_by)
                    VALUES (?, ?, ?, ?, ?)
                    """, id, companyId, normalizedCode, normalizedName, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new ConflictException("A cost centre with that code already exists.");
        }
        audit(companyId, user.getId(), "cost-centre.created", Map.of("costCentreId", id, "code", normalizedCode));
        return new CostCentre(id, normalizedCode, normalizedName, true);
    }

    @Transactional(readOnly = true)
    public List<Project> projects(String token, String companyId) {
        requireMembership(token, companyId);
        return jdbc.query("""
                SELECT p.id, p.code, p.name, p.cost_centre_id, c.code AS cost_centre_code,
                       c.name AS cost_centre_name, p.starts_on, p.ends_on, p.status
                FROM charvix_one.projects p
                LEFT JOIN charvix_one.cost_centres c
                  ON c.id = p.cost_centre_id AND c.company_id = p.company_id
                WHERE p.company_id = ? ORDER BY p.created_at DESC
                """, (row, n) -> new Project(
                row.getString("id"), row.getString("code"), row.getString("name"),
                row.getString("cost_centre_id"), row.getString("cost_centre_code"),
                row.getString("cost_centre_name"), row.getObject("starts_on", LocalDate.class),
                row.getObject("ends_on", LocalDate.class), row.getString("status")
        ), companyId);
    }

    @Transactional
    public Project createProject(
            String token, String companyId, String code, String name, String costCentreId,
            LocalDate startsOn, LocalDate endsOn
    ) {
        AuthUser user = requireMembership(token, companyId);
        String normalizedCode = code.trim().toUpperCase();
        String normalizedName = name.trim();
        if (normalizedCode.isEmpty() || normalizedName.isEmpty()) throw new ConflictException("Code and name are required.");
        if (startsOn != null && endsOn != null && startsOn.isAfter(endsOn)) {
            throw new ConflictException("Project end date must not be before its start date.");
        }
        if (costCentreId != null && !costCentreId.isBlank()) {
            Integer count = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM charvix_one.cost_centres
                    WHERE id = ? AND company_id = ? AND is_active = TRUE
                    """, Integer.class, costCentreId, companyId);
            if (count == null || count != 1) throw new ConflictException("Choose an active cost centre from this company.");
        } else {
            costCentreId = null;
        }
        String id = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.projects
                        (id, company_id, code, name, cost_centre_id, starts_on, ends_on, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, id, companyId, normalizedCode, normalizedName, costCentreId, startsOn, endsOn, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new ConflictException("A project with that code already exists.");
        }
        audit(companyId, user.getId(), "project.created", Map.of("projectId", id, "code", normalizedCode));
        return projects(token, companyId).stream().filter(project -> project.id().equals(id))
                .findFirst().orElseThrow(() -> new IllegalStateException("Saved project could not be loaded."));
    }

    @Transactional(readOnly = true)
    public List<AllocationReport> report(String token, String companyId) {
        requireMembership(token, companyId);
        return jdbc.query("""
                SELECT COALESCE(c.id, p.cost_centre_id) AS cost_centre_id,
                       COALESCE(c.code, pc.code) AS cost_centre_code,
                       COALESCE(c.name, pc.name) AS cost_centre_name,
                       p.id AS project_id, p.code AS project_code, p.name AS project_name,
                       a.account_type,
                       SUM(CASE WHEN a.account_type IN ('REVENUE', 'LIABILITY', 'EQUITY')
                                THEN l.credit - l.debit ELSE l.debit - l.credit END) AS amount
                FROM charvix_one.journal_lines l
                JOIN charvix_one.journal_entries e
                  ON e.id = l.journal_entry_id AND e.company_id = l.company_id AND e.status = 'POSTED'
                JOIN charvix_one.accounts a ON a.id = l.account_id AND a.company_id = l.company_id
                LEFT JOIN charvix_one.projects p ON p.id = l.project_id AND p.company_id = l.company_id
                LEFT JOIN charvix_one.cost_centres c ON c.id = l.cost_centre_id AND c.company_id = l.company_id
                LEFT JOIN charvix_one.cost_centres pc ON pc.id = p.cost_centre_id AND pc.company_id = p.company_id
                WHERE l.company_id = ? AND (l.cost_centre_id IS NOT NULL OR l.project_id IS NOT NULL)
                GROUP BY COALESCE(c.id, p.cost_centre_id), COALESCE(c.code, pc.code),
                         COALESCE(c.name, pc.name), p.id, p.code, p.name, a.account_type
                ORDER BY cost_centre_code, project_code, a.account_type
                """, (row, n) -> new AllocationReport(
                row.getString("cost_centre_id"), row.getString("cost_centre_code"),
                row.getString("cost_centre_name"), row.getString("project_id"),
                row.getString("project_code"), row.getString("project_name"),
                row.getString("account_type"), row.getBigDecimal("amount")
        ), companyId);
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

    private void audit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record project accounting audit details.", impossible);
        }
    }

    public record CostCentre(String id, String code, String name, boolean active) {}
    public record Project(
            String id, String code, String name, String costCentreId, String costCentreCode,
            String costCentreName, LocalDate startsOn, LocalDate endsOn, String status
    ) {}
    public record AllocationReport(
            String costCentreId, String costCentreCode, String costCentreName,
            String projectId, String projectCode, String projectName, String accountType, BigDecimal amount
    ) {}
    public static class UnauthenticatedException extends RuntimeException {}
    public static class AccessDeniedException extends RuntimeException {}
    public static class ConflictException extends RuntimeException {
        public ConflictException(String message) { super(message); }
    }
}
