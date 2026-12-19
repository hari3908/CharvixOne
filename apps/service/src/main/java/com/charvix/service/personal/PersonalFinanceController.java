package com.charvix.service.personal;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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
@RequestMapping("/v1/personal")
public class PersonalFinanceController {
    private final PersonalFinanceService service;

    public PersonalFinanceController(PersonalFinanceService service) {
        this.service = service;
    }

    @GetMapping("/overview")
    public PersonalFinanceService.PersonalOverview overview(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.overview(token);
    }

    @GetMapping("/accounts")
    public List<PersonalFinanceService.PersonalAccount> accounts(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listAccounts(token);
    }

    @PostMapping("/accounts")
    public ResponseEntity<PersonalFinanceService.PersonalAccount> createAccount(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreateAccountBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createAccount(token,
                new PersonalFinanceService.CreateAccountRequest(body.name(), body.accountType(), body.openingBalance())));
    }

    @GetMapping("/transactions")
    public List<PersonalFinanceService.PersonalTransaction> transactions(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listTransactions(token);
    }

    @GetMapping(value = "/transactions/export", produces = "text/csv")
    public ResponseEntity<String> exportTransactions(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("text/csv;charset=UTF-8"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=personal-transactions.csv")
                .body(service.exportTransactionsCsv(token));
    }

    @PostMapping(path = "/transactions/imports", consumes = "text/csv")
    public PersonalFinanceService.PersonalImportSummary importTransactions(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @RequestBody String csv
    ) {
        return service.importTransactionsCsv(token, csv);
    }

    @PostMapping("/transactions")
    public ResponseEntity<PersonalFinanceService.PersonalTransaction> createTransaction(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreateTransactionBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createTransaction(token,
                new PersonalFinanceService.CreateTransactionRequest(body.accountId(), body.transactionDate(),
                        body.direction(), body.amount(), body.category(), body.description())));
    }

    @GetMapping("/budgets")
    public List<PersonalFinanceService.PersonalBudget> budgets(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listBudgets(token);
    }

    @PostMapping("/budgets")
    public ResponseEntity<PersonalFinanceService.PersonalBudget> createBudget(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreateBudgetBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createBudget(token,
                new PersonalFinanceService.CreateBudgetRequest(body.monthStart(), body.category(), body.limitAmount())));
    }

    @GetMapping("/goals")
    public List<PersonalFinanceService.PersonalGoal> goals(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listGoals(token);
    }

    @PostMapping("/goals")
    public ResponseEntity<PersonalFinanceService.PersonalGoal> createGoal(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreateGoalBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createGoal(token,
                new PersonalFinanceService.CreateGoalRequest(body.name(), body.targetAmount(),
                        body.savedAmount() == null ? BigDecimal.ZERO : body.savedAmount(), body.dueDate())));
    }

    @PutMapping("/goals/{goalId}")
    public PersonalFinanceService.PersonalGoal updateGoal(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String goalId,
            @Valid @RequestBody UpdateGoalBody body
    ) {
        return service.updateGoal(token, goalId, new PersonalFinanceService.UpdateGoalRequest(body.savedAmount()));
    }

    @GetMapping("/settings")
    public PersonalSettings settings(@CookieValue(name = "CHARVIX_SESSION", required = false) String token) {
        return new PersonalSettings(service.getCurrency(token));
    }

    @PutMapping("/settings")
    public PersonalSettings updateSettings(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody SettingsBody body
    ) {
        return new PersonalSettings(service.updateCurrency(token, body.currencyCode()));
    }

    @GetMapping("/recurring-transactions")
    public List<PersonalFinanceService.PersonalRecurringTransaction> recurringTransactions(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listRecurringTransactions(token);
    }

    @PostMapping("/recurring-transactions")
    public ResponseEntity<PersonalFinanceService.PersonalRecurringTransaction> createRecurringTransaction(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreateRecurringTransactionBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createRecurringTransaction(token,
                new PersonalFinanceService.CreateRecurringTransactionRequest(
                        body.accountId(), body.startDate(), body.direction(), body.amount(),
                        body.category(), body.description(), body.intervalMonths()
                )));
    }

    @PostMapping("/recurring-transactions/{recurringTransactionId}/record")
    public PersonalFinanceService.PersonalRecurringTransaction recordRecurringTransaction(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String recurringTransactionId
    ) {
        return service.recordRecurringTransaction(token, recurringTransactionId);
    }

    @GetMapping("/reminders")
    public List<PersonalFinanceService.PersonalReminder> reminders(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listReminders(token);
    }

    @PostMapping("/reminders")
    public ResponseEntity<PersonalFinanceService.PersonalReminder> createReminder(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreateReminderBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createReminder(token,
                new PersonalFinanceService.CreateReminderRequest(body.title(), body.dueDate())));
    }

    @PutMapping("/reminders/{reminderId}/complete")
    public PersonalFinanceService.PersonalReminder completeReminder(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String reminderId
    ) {
        return service.completeReminder(token, reminderId);
    }

    @GetMapping("/cards")
    public List<PersonalFinanceService.PersonalCard> cards(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listCards(token);
    }

    @PostMapping("/cards")
    public ResponseEntity<PersonalFinanceService.PersonalCard> createCard(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreatePersonalCardBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createCard(token,
                new PersonalFinanceService.CreatePersonalCardRequest(
                        body.displayName(), body.issuer(), body.lastFour(), body.creditLimit(),
                        body.statementDay(), body.paymentDueDay()
                )));
    }

    @GetMapping("/loans")
    public List<PersonalFinanceService.PersonalLoan> loans(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token
    ) {
        return service.listLoans(token);
    }

    @PostMapping("/loans")
    public ResponseEntity<PersonalFinanceService.PersonalLoan> createLoan(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @Valid @RequestBody CreatePersonalLoanBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.createLoan(token,
                new PersonalFinanceService.CreatePersonalLoanRequest(
                        body.name(), body.lender(), body.principal(), body.annualInterestRate(),
                        body.termMonths(), body.firstPaymentDate(), body.proceedsAccountId()
                )));
    }

    @PostMapping("/loans/{loanId}/payments")
    public PersonalFinanceService.PersonalLoan recordLoanPayment(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String token,
            @PathVariable String loanId,
            @Valid @RequestBody RecordPersonalLoanPaymentBody body
    ) {
        return service.recordLoanPayment(token, loanId,
                new PersonalFinanceService.RecordPersonalLoanPaymentRequest(body.paymentAccountId()));
    }

    public record CreateAccountBody(
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Pattern(regexp = "ASSET|LIABILITY") String accountType,
            @NotNull @DecimalMin("0.00") @Digits(integer = 15, fraction = 4) BigDecimal openingBalance
    ) {}
    public record CreateTransactionBody(
            @NotBlank @Size(max = 36) String accountId,
            @NotNull LocalDate transactionDate,
            @NotBlank @Pattern(regexp = "INCOME|EXPENSE") String direction,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal amount,
            @NotBlank @Size(max = 60) String category,
            @NotBlank @Size(max = 240) String description
    ) {}
    public record CreateBudgetBody(
            @NotNull LocalDate monthStart,
            @NotBlank @Size(max = 60) String category,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal limitAmount
    ) {}
    public record CreateGoalBody(
            @NotBlank @Size(max = 100) String name,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal targetAmount,
            @DecimalMin("0.00") @Digits(integer = 15, fraction = 4) BigDecimal savedAmount,
            LocalDate dueDate
    ) {}
    public record UpdateGoalBody(
            @NotNull @DecimalMin("0.00") @Digits(integer = 15, fraction = 4) BigDecimal savedAmount
    ) {}
    public record SettingsBody(@NotBlank @Pattern(regexp = "[A-Za-z]{3}") String currencyCode) {}
    public record CreateRecurringTransactionBody(
            @NotBlank @Size(max = 36) String accountId,
            @NotNull LocalDate startDate,
            @NotBlank @Pattern(regexp = "INCOME|EXPENSE") String direction,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal amount,
            @NotBlank @Size(max = 60) String category,
            @NotBlank @Size(max = 240) String description,
            @Min(1) @Max(120) int intervalMonths
    ) {}
    public record CreateReminderBody(
            @NotBlank @Size(max = 160) String title,
            @NotNull LocalDate dueDate
    ) {}
    public record CreatePersonalCardBody(
            @NotBlank @Size(max = 100) String displayName,
            @NotBlank @Size(max = 100) String issuer,
            @NotBlank @Pattern(regexp = "\\d{4}") String lastFour,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal creditLimit,
            @Min(1) @Max(28) int statementDay,
            @Min(1) @Max(28) int paymentDueDay
    ) {}
    public record CreatePersonalLoanBody(
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Size(max = 100) String lender,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal principal,
            @NotNull @DecimalMin("0.0000") @jakarta.validation.constraints.DecimalMax("100.0000")
                    @Digits(integer = 3, fraction = 4) BigDecimal annualInterestRate,
            @Min(1) @Max(600) int termMonths,
            @NotNull LocalDate firstPaymentDate,
            @NotBlank @Size(max = 36) String proceedsAccountId
    ) {}
    public record RecordPersonalLoanPaymentBody(@NotBlank @Size(max = 36) String paymentAccountId) {}
    public record PersonalSettings(String currencyCode) {}
}

@RestControllerAdvice(assignableTypes = PersonalFinanceController.class)
class PersonalFinanceExceptionHandler {
    @ExceptionHandler(PersonalFinanceService.PersonalUnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(PersonalFinanceService.PersonalConflictException.class)
    ResponseEntity<Map<String, String>> conflict(PersonalFinanceService.PersonalConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
