package com.charvix.service.projects;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/companies/{companyId}")
public class ProjectAccountingController {
    private final ProjectAccountingService service;

    public ProjectAccountingController(ProjectAccountingService service) {
        this.service = service;
    }

    @GetMapping("/cost-centres")
    public List<ProjectAccountingService.CostCentre> costCentres(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return service.costCentres(sessionToken, companyId);
    }

    @PostMapping("/cost-centres")
    public ResponseEntity<ProjectAccountingService.CostCentre> createCostCentre(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateCostCentreBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                service.createCostCentre(sessionToken, companyId, body.code(), body.name())
        );
    }

    @GetMapping("/projects")
    public List<ProjectAccountingService.Project> projects(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return service.projects(sessionToken, companyId);
    }

    @PostMapping("/projects")
    public ResponseEntity<ProjectAccountingService.Project> createProject(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateProjectBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createProject(
                sessionToken, companyId, body.code(), body.name(), body.costCentreId(), body.startsOn(), body.endsOn()
        ));
    }

    @GetMapping("/reports/project-accounting")
    public List<ProjectAccountingService.AllocationReport> report(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return service.report(sessionToken, companyId);
    }

    public record CreateCostCentreBody(@NotBlank @Size(max = 30) String code, @NotBlank @Size(max = 120) String name) {}
    public record CreateProjectBody(
            @NotBlank @Size(max = 30) String code,
            @NotBlank @Size(max = 120) String name,
            @Size(max = 36) String costCentreId,
            LocalDate startsOn,
            LocalDate endsOn
    ) {}
}

@RestControllerAdvice(assignableTypes = ProjectAccountingController.class)
class ProjectAccountingExceptionHandler {
    @ExceptionHandler(ProjectAccountingService.UnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(ProjectAccountingService.AccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(ProjectAccountingService.ConflictException.class)
    ResponseEntity<Map<String, String>> conflict(ProjectAccountingService.ConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
