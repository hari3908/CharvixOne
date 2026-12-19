package com.charvix.service.taxes;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/companies/{companyId}")
public class TaxController {
    private final TaxService taxService;

    public TaxController(TaxService taxService) {
        this.taxService = taxService;
    }

    @GetMapping("/tax-codes")
    public List<TaxService.TaxCodeSummary> taxCodes(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return taxService.taxCodes(sessionToken, companyId);
    }

    @PostMapping("/tax-codes")
    public ResponseEntity<TaxService.TaxCodeSummary> createTaxCode(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateTaxCodeBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(taxService.createTaxCode(
                sessionToken, companyId,
                new TaxService.CreateTaxCodeRequest(
                        body.code(), body.name(), body.scope(), body.rate(), body.accountId()
                )
        ));
    }

    @PutMapping("/tax-codes/{taxCodeId}")
    public TaxService.TaxCodeSummary updateTaxCode(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String taxCodeId,
            @Valid @RequestBody UpdateTaxCodeBody body
    ) {
        return taxService.updateTaxCode(
                sessionToken, companyId, taxCodeId,
                new TaxService.UpdateTaxCodeRequest(body.name(), body.rate(), body.accountId(), body.active())
        );
    }

    @GetMapping("/reports/tax-register")
    public List<TaxService.TaxRegisterRow> taxRegister(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @RequestParam String scope,
            @RequestParam LocalDate from,
            @RequestParam LocalDate to
    ) {
        return taxService.taxRegister(sessionToken, companyId, scope, from, to);
    }

    public record CreateTaxCodeBody(
            @NotBlank @Size(max = 24) @Pattern(regexp = "^[A-Za-z0-9._-]+$") String code,
            @NotBlank @Size(max = 120) String name,
            @NotBlank @Pattern(regexp = "^(?i:SALES|PURCHASE)$") String scope,
            @NotNull @DecimalMin("0.0000") @DecimalMax("100.0000") @Digits(integer = 3, fraction = 4) BigDecimal rate,
            @NotBlank @Size(max = 36) String accountId
    ) {}

    public record UpdateTaxCodeBody(
            @NotBlank @Size(max = 120) String name,
            @NotNull @DecimalMin("0.0000") @DecimalMax("100.0000") @Digits(integer = 3, fraction = 4) BigDecimal rate,
            @NotBlank @Size(max = 36) String accountId,
            boolean active
    ) {}
}

@RestControllerAdvice(assignableTypes = TaxController.class)
class TaxExceptionHandler {
    @ExceptionHandler(TaxService.TaxUnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(TaxService.TaxAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(TaxService.TaxConflictException.class)
    ResponseEntity<Map<String, String>> conflict(TaxService.TaxConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(TaxService.TaxNotFoundException.class)
    ResponseEntity<Map<String, String>> notFound(TaxService.TaxNotFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
