package com.charvix.service.accounting;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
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
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/companies/{companyId}")
public class AccountingController {
    private final AccountingService accountingService;

    public AccountingController(AccountingService accountingService) {
        this.accountingService = accountingService;
    }

    @GetMapping("/accounts")
    public List<AccountingService.AccountSummary> accounts(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.listAccounts(sessionToken, companyId);
    }

    @PostMapping("/accounts/initialize")
    public List<AccountingService.AccountSummary> initializeChart(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.initializeChartForSession(sessionToken, companyId);
    }

    @PostMapping("/accounts")
    public ResponseEntity<AccountingService.AccountSummary> createAccount(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateAccountBody body
    ) {
        var result = accountingService.createAccount(
                sessionToken,
                companyId,
                new AccountingService.CreateAccountRequest(body.code(), body.name(), body.accountType(), body.cashBank())
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @GetMapping("/journals")
    public List<AccountingService.JournalSummary> journals(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.listJournals(sessionToken, companyId);
    }

    @PostMapping("/journals")
    public ResponseEntity<AccountingService.JournalSummary> postJournal(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateJournalBody body
    ) {
        var result = accountingService.postJournal(
                sessionToken,
                companyId,
                new AccountingService.CreateJournalRequest(
                        body.reference(),
                        body.entryDate(),
                        body.description(),
                        body.lines().stream()
                                .map(line -> new AccountingService.CreateJournalLine(
                                        line.accountId(), line.description(), line.debit(), line.credit(),
                                        line.costCentreId(), line.projectId()
                                ))
                                .toList()
                )
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @GetMapping("/financial-year")
    public AccountingService.FinancialYearSummary financialYear(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.financialYear(sessionToken, companyId);
    }

    @PostMapping("/financial-year/close")
    public AccountingService.PeriodCloseResult closeFinancialYear(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.closeFinancialYear(sessionToken, companyId);
    }

    @PostMapping("/journals/{journalId}/reverse")
    public ResponseEntity<AccountingService.JournalSummary> reverseJournal(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String journalId,
            @Valid @RequestBody ReverseJournalBody body
    ) {
        var result = accountingService.reverseJournal(
                sessionToken,
                companyId,
                journalId,
                new AccountingService.ReverseJournalRequest(body.reversalDate(), body.reason())
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @GetMapping("/reports/trial-balance")
    public List<AccountingService.TrialBalanceRow> trialBalance(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.trialBalance(sessionToken, companyId);
    }

    @GetMapping("/reports/profit-and-loss")
    public AccountingService.ProfitAndLossReport profitAndLoss(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.profitAndLoss(sessionToken, companyId);
    }

    @GetMapping("/reports/balance-sheet")
    public AccountingService.BalanceSheetReport balanceSheet(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.balanceSheet(sessionToken, companyId);
    }

    @GetMapping("/reports/cash-flow")
    public AccountingService.CashFlowReport cashFlow(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return accountingService.cashFlow(sessionToken, companyId);
    }

    @GetMapping("/accounts/{accountId}/ledger")
    public List<AccountingService.LedgerRow> ledger(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String accountId
    ) {
        return accountingService.accountLedger(sessionToken, companyId, accountId);
    }

    public record CreateAccountBody(
            @NotBlank @Size(max = 20) @Pattern(regexp = "^[A-Za-z0-9._-]+$") String code,
            @NotBlank @Size(max = 120) String name,
            @NotBlank @Pattern(regexp = "^(?i:ASSET|LIABILITY|EQUITY|REVENUE|EXPENSE)$") String accountType,
            Boolean cashBank
    ) {}

    public record CreateJournalBody(
            @NotBlank @Size(max = 40) String reference,
            @NotNull LocalDate entryDate,
            @NotBlank @Size(max = 240) String description,
            @NotEmpty @Size(min = 2, max = 100) List<@Valid CreateJournalLineBody> lines
    ) {}

    public record ReverseJournalBody(
            @NotNull LocalDate reversalDate,
            @NotBlank @Size(max = 200) String reason
    ) {}

    public record CreateJournalLineBody(
            @NotBlank String accountId,
            @Size(max = 240) String description,
            @NotNull @DecimalMin("0.0000") @Digits(integer = 15, fraction = 4) BigDecimal debit,
            @NotNull @DecimalMin("0.0000") @Digits(integer = 15, fraction = 4) BigDecimal credit,
            @Size(max = 36) String costCentreId,
            @Size(max = 36) String projectId
    ) {}
}

@RestControllerAdvice(assignableTypes = AccountingController.class)
class AccountingExceptionHandler {
    @ExceptionHandler(AccountingService.UnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(AccountingService.AccountingAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(AccountingService.AccountingConflictException.class)
    ResponseEntity<Map<String, String>> conflict(AccountingService.AccountingConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
