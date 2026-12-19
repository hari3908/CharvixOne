package com.charvix.service.assets;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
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
@RequestMapping("/v1/companies/{companyId}")
public class FixedAssetsController {
    private final FixedAssetsService fixedAssetsService;

    public FixedAssetsController(FixedAssetsService fixedAssetsService) {
        this.fixedAssetsService = fixedAssetsService;
    }

    @GetMapping("/fixed-assets")
    public List<FixedAssetsService.AssetSummary> list(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return fixedAssetsService.list(sessionToken, companyId);
    }

    @PostMapping("/fixed-assets")
    public ResponseEntity<FixedAssetsService.AssetSummary> create(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody CreateAssetBody body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(fixedAssetsService.create(
                sessionToken,
                companyId,
                new FixedAssetsService.CreateAssetRequest(
                        body.assetNumber(), body.name(), body.acquiredOn(), body.cost(), body.residualValue(),
                        body.usefulLifeMonths(), body.assetAccountId(), body.accumulatedDepreciationAccountId(),
                        body.depreciationExpenseAccountId(), body.fundingAccountId()
                )
        ));
    }

    @GetMapping("/fixed-assets/depreciation")
    public List<FixedAssetsService.DepreciationSummary> depreciation(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId
    ) {
        return fixedAssetsService.depreciationEntries(sessionToken, companyId);
    }

    @PostMapping("/fixed-assets/depreciation/run")
    public FixedAssetsService.DepreciationRunResult runDepreciation(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @Valid @RequestBody RunDepreciationBody body
    ) {
        return fixedAssetsService.runDepreciation(sessionToken, companyId, body.throughDate());
    }

    @PostMapping("/fixed-assets/{assetId}/dispose")
    public FixedAssetsService.AssetSummary dispose(
            @CookieValue(name = "CHARVIX_SESSION", required = false) String sessionToken,
            @PathVariable String companyId,
            @PathVariable String assetId,
            @Valid @RequestBody DisposeAssetBody body
    ) {
        return fixedAssetsService.dispose(sessionToken, companyId, assetId,
                new FixedAssetsService.DisposalRequest(body.disposedOn(), body.proceeds(),
                        body.proceedsAccountId(), body.gainAccountId(), body.lossAccountId()));
    }

    public record CreateAssetBody(
            @NotBlank @Size(max = 30) String assetNumber,
            @NotBlank @Size(max = 120) String name,
            @NotNull LocalDate acquiredOn,
            @NotNull @DecimalMin(value = "0.0001") @Digits(integer = 15, fraction = 4) BigDecimal cost,
            @NotNull @DecimalMin("0.00") @Digits(integer = 15, fraction = 4) BigDecimal residualValue,
            @Min(1) int usefulLifeMonths,
            @NotBlank @Size(max = 36) String assetAccountId,
            @NotBlank @Size(max = 36) String accumulatedDepreciationAccountId,
            @NotBlank @Size(max = 36) String depreciationExpenseAccountId,
            @NotBlank @Size(max = 36) String fundingAccountId
    ) {}

    public record RunDepreciationBody(@NotNull LocalDate throughDate) {}
    public record DisposeAssetBody(
            @NotNull LocalDate disposedOn,
            @NotNull @DecimalMin("0.00") @Digits(integer = 15, fraction = 4) BigDecimal proceeds,
            @Size(max = 36) String proceedsAccountId,
            @Size(max = 36) String gainAccountId,
            @Size(max = 36) String lossAccountId
    ) {}
}

@RestControllerAdvice(assignableTypes = FixedAssetsController.class)
class FixedAssetsExceptionHandler {
    @ExceptionHandler(FixedAssetsService.UnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthenticated() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Authentication required"));
    }

    @ExceptionHandler(FixedAssetsService.AssetAccessDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("error", "Company access denied"));
    }

    @ExceptionHandler(FixedAssetsService.AssetConflictException.class)
    ResponseEntity<Map<String, String>> conflict(FixedAssetsService.AssetConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", exception.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }
}
