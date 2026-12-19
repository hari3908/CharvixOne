package com.charvix.service.payroll;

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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/companies/{companyId}/payroll")
public class PayrollController {
    private final PayrollService service;

    public PayrollController(PayrollService service) {
        this.service = service;
    }

    @GetMapping("/employees")
    public List<PayrollService.EmployeeSummary> employees(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String companyId
    ) {
        return service.employees(token, companyId);
    }

    @PostMapping("/employees")
    public ResponseEntity<PayrollService.EmployeeSummary> createEmployee(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String companyId,
            @Valid @RequestBody CreateEmployeeBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createEmployee(
                token, companyId, body.code(), body.name(), body.monthlyGrossPay(), body.costCentreId()
        ));
    }

    @GetMapping("/runs")
    public List<PayrollService.PayrollRunSummary> runs(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String companyId
    ) {
        return service.runs(token, companyId);
    }

    @PostMapping("/runs")
    public ResponseEntity<PayrollService.PayrollRunSummary> createRun(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String companyId,
            @Valid @RequestBody CreatePayrollRunBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createRun(
                token,
                companyId,
                new PayrollService.CreateRunRequest(
                        body.reference(), body.runDate(), body.payrollExpenseAccountId(),
                        body.withholdingLiabilityAccountId(), body.wagesPayableAccountId(),
                        body.lines().stream().map(line -> new PayrollService.CreateRunLine(
                                line.employeeId(), line.grossPay(), line.deductions()
                        )).toList()
                )
        ));
    }

    @PostMapping("/runs/{runId}/pay")
    public PayrollService.PayrollRunSummary payRun(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String companyId,
            @PathVariable String runId,
            @Valid @RequestBody PayPayrollRunBody body
    ) {
        return service.payRun(token, companyId, runId, body.paymentDate(), body.fundingAccountId());
    }

    public record CreateEmployeeBody(
            @NotBlank @Size(max = 30) String code,
            @NotBlank @Size(max = 120) String name,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal monthlyGrossPay,
            @Size(max = 36) String costCentreId
    ) {}
    public record CreatePayrollRunBody(
            @NotBlank @Size(max = 40) String reference,
            @NotNull LocalDate runDate,
            @NotBlank @Size(max = 36) String payrollExpenseAccountId,
            @NotBlank @Size(max = 36) String withholdingLiabilityAccountId,
            @NotBlank @Size(max = 36) String wagesPayableAccountId,
            @NotEmpty @Size(max = 300) List<@Valid CreatePayrollRunLineBody> lines
    ) {}
    public record CreatePayrollRunLineBody(
            @NotBlank @Size(max = 36) String employeeId,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal grossPay,
            @NotNull @DecimalMin("0.00") @Digits(integer = 15, fraction = 4) BigDecimal deductions
    ) {}
    public record PayPayrollRunBody(@NotNull LocalDate paymentDate, @NotBlank @Size(max = 36) String fundingAccountId) {}
}

@RestControllerAdvice(assignableTypes = PayrollController.class)
class PayrollExceptionHandler {
    @ExceptionHandler(PayrollService.UnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(PayrollService.AccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(PayrollService.ConflictException.class)
    ResponseEntity<Map<String, String>> conflict(PayrollService.ConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
