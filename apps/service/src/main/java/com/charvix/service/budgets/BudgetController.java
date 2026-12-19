package com.charvix.service.budgets;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/companies/{companyId}/budgets")
public class BudgetController {
    private final BudgetService budgetService;

    public BudgetController(BudgetService budgetService) {
        this.budgetService = budgetService;
    }

    @GetMapping
    public List<BudgetService.BudgetPlanSummary> list(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return budgetService.list(sessionToken, companyId);
    }

    @PostMapping
    public ResponseEntity<BudgetService.BudgetPlanSummary> create(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateBudgetBody body
    ) {
        var result = budgetService.create(
                sessionToken,
                companyId,
                new BudgetService.CreateBudgetRequest(
                        body.name(),
                        body.lines().stream()
                                .map(line -> new BudgetService.CreateBudgetLine(
                                        line.accountId(), line.periodStart(), line.amount()
                                ))
                                .toList()
                )
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @PutMapping("/{budgetId}")
    public BudgetService.BudgetPlanSummary update(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String budgetId,
            @Valid @RequestBody CreateBudgetBody body
    ) {
        return budgetService.update(
                sessionToken,
                companyId,
                budgetId,
                new BudgetService.CreateBudgetRequest(
                        body.name(),
                        body.lines().stream()
                                .map(line -> new BudgetService.CreateBudgetLine(
                                        line.accountId(), line.periodStart(), line.amount()
                                ))
                                .toList()
                )
        );
    }

    public record CreateBudgetBody(
            @NotBlank @Size(max = 120) String name,
            @NotEmpty @Size(max = 120) List<@Valid CreateBudgetLineBody> lines
    ) {}

    public record CreateBudgetLineBody(
            @NotBlank @Size(max = 36) String accountId,
            @NotNull LocalDate periodStart,
            @NotNull @DecimalMin("0.00") @Digits(integer = 15, fraction = 4) BigDecimal amount
    ) {}
}

@RestControllerAdvice(assignableTypes = BudgetController.class)
class BudgetExceptionHandler {
    @ExceptionHandler(BudgetService.UnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(BudgetService.BudgetAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(BudgetService.BudgetConflictException.class)
    ResponseEntity<Map<String, String>> conflict(BudgetService.BudgetConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
