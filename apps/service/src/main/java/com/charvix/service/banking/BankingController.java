package com.charvix.service.banking;

import jakarta.validation.Valid;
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
public class BankingController {
    private final BankingService bankingService;

    public BankingController(BankingService bankingService) {
        this.bankingService = bankingService;
    }

    @GetMapping("/bank-accounts")
    public List<BankingService.BankAccountSummary> bankAccounts(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return bankingService.bankAccounts(sessionToken, companyId);
    }

    @PostMapping("/bank-accounts")
    public ResponseEntity<BankingService.BankAccountSummary> createBankAccount(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateBankAccountBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(bankingService.createBankAccount(
                sessionToken, companyId,
                new BankingService.CreateBankAccountRequest(body.accountId(), body.displayName(), body.accountLastFour())
        ));
    }

    @GetMapping("/bank-accounts/{bankAccountId}/statement-lines")
    public List<BankingService.StatementLineSummary> statementLines(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String bankAccountId
    ) {
        return bankingService.statementLines(sessionToken, companyId, bankAccountId);
    }

    @PostMapping("/bank-accounts/{bankAccountId}/statement-lines")
    public ResponseEntity<BankingService.StatementLineSummary> createStatementLine(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String bankAccountId,
            @Valid @RequestBody CreateStatementLineBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(bankingService.createStatementLine(
                sessionToken, companyId, bankAccountId,
                new BankingService.CreateStatementLineRequest(
                        body.transactionDate(), body.description(), body.reference(), body.amount()
                )
        ));
    }

    @PostMapping(path = "/bank-accounts/{bankAccountId}/statement-imports", consumes = "text/csv")
    public ResponseEntity<BankingService.StatementImportSummary> importStatementCsv(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String bankAccountId,
            @RequestParam(defaultValue = "statement.csv") String fileName,
            @RequestBody String csv
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(bankingService.importStatementCsv(
                sessionToken, companyId, bankAccountId, fileName, csv
        ));
    }

    @GetMapping("/bank-accounts/{bankAccountId}/unmatched-book-transactions")
    public List<BankingService.BookTransactionSummary> unmatchedBookTransactions(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String bankAccountId
    ) {
        return bankingService.unmatchedBookTransactions(sessionToken, companyId, bankAccountId);
    }

    @PostMapping("/bank-statement-lines/{statementLineId}/match")
    public BankingService.StatementLineSummary matchStatementLine(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String statementLineId,
            @Valid @RequestBody MatchStatementLineBody body
    ) {
        return bankingService.matchStatementLine(
                sessionToken, companyId, statementLineId, body.journalLineId()
        );
    }

    public record CreateBankAccountBody(
            @NotBlank @Size(max = 36) String accountId,
            @NotBlank @Size(max = 120) String displayName,
            @NotBlank @Pattern(regexp = "\\d{4}") String accountLastFour
    ) {}

    public record CreateStatementLineBody(
            @NotNull LocalDate transactionDate,
            @NotBlank @Size(max = 240) String description,
            @Size(max = 80) String reference,
            @NotNull @DecimalMin(value = "-99999999999999999.99") @Digits(integer = 17, fraction = 2) BigDecimal amount
    ) {}

    public record MatchStatementLineBody(@NotBlank @Size(max = 36) String journalLineId) {}
}

@RestControllerAdvice(assignableTypes = BankingController.class)
class BankingExceptionHandler {
    @ExceptionHandler(BankingService.BankingUnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(BankingService.BankingAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(BankingService.BankingConflictException.class)
    ResponseEntity<Map<String, String>> conflict(BankingService.BankingConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(BankingService.BankingNotFoundException.class)
    ResponseEntity<Map<String, String>> notFound(BankingService.BankingNotFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
