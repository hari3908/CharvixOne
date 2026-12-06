package com.charvix.service.company;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/companies")
public class CompanyController {
    private final CompanyService companyService;

    public CompanyController(CompanyService companyService) {
        this.companyService = companyService;
    }

    @GetMapping
    public List<CompanyService.CompanySummary> list(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken
    ) {
        return companyService.listForSession(sessionToken);
    }

    @PostMapping
    public ResponseEntity<CompanyService.CompanySummary> create(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @Valid @RequestBody CreateCompanyBody body
    ) {
        CompanyService.CompanySummary created = companyService.create(
                sessionToken,
                new CompanyService.CreateCompanyRequest(
                        body.companyName(),
                        body.branchName(),
                        body.currencyCode(),
                        body.financialYearStart()
                )
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    public record CreateCompanyBody(
            @NotBlank @Size(max = 160) String companyName,
            @NotBlank @Size(max = 120) String branchName,
            @NotBlank @Pattern(regexp = "^[A-Z]{3}$") String currencyCode,
            @NotNull LocalDate financialYearStart
    ) {
    }
}

@RestControllerAdvice(assignableTypes = CompanyController.class)
class CompanyExceptionHandler {
    @ExceptionHandler(CompanyService.UnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> statusError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode())
                .body(Map.of("error", exception.getReason() == null ? "Request failed" : exception.getReason()));
    }
}
