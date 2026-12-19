package com.charvix.service.assets;

import com.charvix.service.auth.AuthService;
import com.charvix.service.auth.AuthUser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class FixedAssetsService {
    private static final BigDecimal ZERO = new BigDecimal("0.0000");
    private final JdbcTemplate jdbc;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public FixedAssetsService(JdbcTemplate jdbc, AuthService authService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<AssetSummary> list(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT a.id, a.asset_number, a.name, a.acquired_on, a.cost, a.residual_value,
                       a.useful_life_months, a.asset_account_id, asset_account.code AS asset_account_code,
                       asset_account.name AS asset_account_name,
                       a.accumulated_depreciation_account_id, accumulated_account.code AS accumulated_account_code,
                       accumulated_account.name AS accumulated_account_name,
                       a.depreciation_expense_account_id, expense_account.code AS expense_account_code,
                       expense_account.name AS expense_account_name,
                       a.funding_account_id, funding_account.code AS funding_account_code,
                       funding_account.name AS funding_account_name,
                       disposal.disposed_on, disposal.proceeds AS disposal_proceeds,
                       disposal.journal_entry_id AS disposal_journal_id,
                       COALESCE(SUM(d.amount), 0) AS accumulated_depreciation
                FROM charvix_one.fixed_assets a
                JOIN charvix_one.accounts asset_account
                  ON asset_account.id = a.asset_account_id AND asset_account.company_id = a.company_id
                JOIN charvix_one.accounts accumulated_account
                  ON accumulated_account.id = a.accumulated_depreciation_account_id AND accumulated_account.company_id = a.company_id
                JOIN charvix_one.accounts expense_account
                  ON expense_account.id = a.depreciation_expense_account_id AND expense_account.company_id = a.company_id
                JOIN charvix_one.accounts funding_account
                  ON funding_account.id = a.funding_account_id AND funding_account.company_id = a.company_id
                LEFT JOIN charvix_one.asset_depreciation_entries d
                  ON d.asset_id = a.id AND d.company_id = a.company_id
                LEFT JOIN charvix_one.asset_disposals disposal
                  ON disposal.asset_id = a.id AND disposal.company_id = a.company_id
                WHERE a.company_id = ?
                GROUP BY a.id, asset_account.code, asset_account.name, accumulated_account.code,
                         accumulated_account.name, expense_account.code, expense_account.name,
                         funding_account.code, funding_account.name, disposal.disposed_on,
                         disposal.proceeds, disposal.journal_entry_id
                ORDER BY a.acquired_on DESC, a.asset_number
                """,
                (result, row) -> {
                    BigDecimal cost = result.getBigDecimal("cost");
                    BigDecimal accumulated = result.getBigDecimal("accumulated_depreciation");
                    LocalDate disposedOn = result.getObject("disposed_on", LocalDate.class);
                    return new AssetSummary(
                            result.getString("id"), result.getString("asset_number"), result.getString("name"),
                            result.getObject("acquired_on", LocalDate.class), cost,
                            result.getBigDecimal("residual_value"), result.getInt("useful_life_months"),
                            result.getString("asset_account_id"),
                            result.getString("asset_account_code") + " · " + result.getString("asset_account_name"),
                            result.getString("accumulated_depreciation_account_id"),
                            result.getString("accumulated_account_code") + " · " + result.getString("accumulated_account_name"),
                            result.getString("depreciation_expense_account_id"),
                            result.getString("expense_account_code") + " · " + result.getString("expense_account_name"),
                            result.getString("funding_account_id"),
                            result.getString("funding_account_code") + " · " + result.getString("funding_account_name"),
                            accumulated, cost.subtract(accumulated), disposedOn,
                            result.getBigDecimal("disposal_proceeds"),
                            result.getString("disposal_journal_id"), disposedOn != null
                    );
                },
                companyId
        );
    }

    @Transactional
    public AssetSummary create(String sessionToken, String companyId, CreateAssetRequest request) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        String number = request.assetNumber().trim();
        String name = request.name().trim();
        BigDecimal cost = money(request.cost());
        BigDecimal residual = money(request.residualValue());
        if (number.isEmpty() || name.isEmpty()) throw new AssetConflictException("Asset number and name are required.");
        if (cost.signum() <= 0 || residual.signum() < 0 || residual.compareTo(cost) >= 0) {
            throw new AssetConflictException("Cost must be positive and residual value must be less than cost.");
        }
        if (request.usefulLifeMonths() < 1 || request.usefulLifeMonths() > 1200) {
            throw new AssetConflictException("Useful life must be between 1 and 1200 months.");
        }
        if (request.acquiredOn().isBefore(year.startsOn()) || request.acquiredOn().isAfter(year.endsOn())) {
            throw new AssetConflictException("Acquisition date must be within the active financial year.");
        }
        if (request.acquiredOn().isAfter(LocalDate.now())) {
            throw new AssetConflictException("Acquisition date cannot be in the future.");
        }
        requireAccount(companyId, request.assetAccountId(), "ASSET", "Choose an active fixed-asset account.");
        requireAccumulatedDepreciationAccount(companyId, request.accumulatedDepreciationAccountId());
        requireAccount(companyId, request.depreciationExpenseAccountId(), "EXPENSE",
                "Choose an active depreciation expense account.");
        requireFundingAccount(companyId, request.fundingAccountId());
        if (request.assetAccountId().equals(request.accumulatedDepreciationAccountId())) {
            throw new AssetConflictException("Fixed-asset and accumulated-depreciation accounts must be different.");
        }
        if (request.fundingAccountId().equals(request.assetAccountId()) ||
                request.fundingAccountId().equals(request.accumulatedDepreciationAccountId())) {
            throw new AssetConflictException("The funding account must differ from the fixed-asset and accumulated-depreciation accounts.");
        }

        String id = UUID.randomUUID().toString();
        String reference = "FA-ACQ-" + id.substring(0, 8).toUpperCase();
        String journalId = UUID.randomUUID().toString();
        try {
            insertJournal(companyId, year, user.getId(), journalId, reference, request.acquiredOn(),
                    "Acquisition of " + number + " · " + name,
                    request.assetAccountId(), request.fundingAccountId(), cost,
                    "Asset purchase", "Purchase funding");
            jdbc.update("""
                    INSERT INTO charvix_one.fixed_assets
                        (id, company_id, asset_number, name, acquired_on, cost, residual_value,
                         useful_life_months, asset_account_id, accumulated_depreciation_account_id,
                         depreciation_expense_account_id, funding_account_id, acquisition_journal_id, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, id, companyId, number, name, request.acquiredOn(), cost, residual,
                    request.usefulLifeMonths(), request.assetAccountId(), request.accumulatedDepreciationAccountId(),
                    request.depreciationExpenseAccountId(), request.fundingAccountId(), journalId, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new AssetConflictException("An asset with that number already exists in this company.");
        }
        writeAudit(companyId, user.getId(), "fixed-asset.created", Map.of(
                "assetId", id, "assetNumber", number, "name", name, "acquisitionJournalId", journalId
        ));
        return list(sessionToken, companyId).stream()
                .filter(asset -> asset.id().equals(id))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Saved asset was not available after saving."));
    }

    @Transactional(readOnly = true)
    public List<DepreciationSummary> depreciationEntries(String sessionToken, String companyId) {
        requireMembership(sessionToken, companyId);
        return jdbc.query("""
                SELECT d.id, d.asset_id, a.asset_number, a.name AS asset_name, d.period_start, d.amount,
                       j.id AS journal_entry_id, j.reference AS journal_reference
                FROM charvix_one.asset_depreciation_entries d
                JOIN charvix_one.fixed_assets a ON a.id = d.asset_id AND a.company_id = d.company_id
                JOIN charvix_one.journal_entries j ON j.id = d.journal_entry_id AND j.company_id = d.company_id
                WHERE d.company_id = ?
                ORDER BY d.period_start DESC, a.asset_number
                """,
                (result, row) -> new DepreciationSummary(
                        result.getString("id"), result.getString("asset_id"),
                        result.getString("asset_number"), result.getString("asset_name"),
                        result.getObject("period_start", LocalDate.class), result.getBigDecimal("amount"),
                        result.getString("journal_entry_id"), result.getString("journal_reference")
                ),
                companyId
        );
    }

    @Transactional
    public DepreciationRunResult runDepreciation(String sessionToken, String companyId, LocalDate throughDate) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        if (!throughDate.equals(throughDate.withDayOfMonth(1)) ||
                throughDate.isBefore(firstFullMonth(year.startsOn())) ||
                throughDate.isAfter(year.endsOn().withDayOfMonth(1)) ||
                throughDate.isAfter(LocalDate.now().withDayOfMonth(1))) {
            throw new AssetConflictException("Choose a completed or current month within the active financial year.");
        }

        List<DepreciationAsset> assets = jdbc.query("""
                SELECT a.id, a.asset_number, a.name, a.acquired_on, a.cost, a.residual_value,
                       a.useful_life_months, a.accumulated_depreciation_account_id,
                       a.depreciation_expense_account_id,
                       COALESCE(SUM(d.amount), 0) AS posted_amount
                FROM charvix_one.fixed_assets a
                LEFT JOIN charvix_one.asset_depreciation_entries d
                  ON d.asset_id = a.id AND d.company_id = a.company_id
                WHERE a.company_id = ?
                  AND NOT EXISTS (
                      SELECT 1 FROM charvix_one.asset_disposals disposal
                      WHERE disposal.asset_id = a.id AND disposal.company_id = a.company_id
                  )
                GROUP BY a.id
                ORDER BY a.asset_number
                """,
                (result, row) -> new DepreciationAsset(
                        result.getString("id"), result.getString("asset_number"), result.getString("name"),
                        result.getObject("acquired_on", LocalDate.class), result.getBigDecimal("cost"),
                        result.getBigDecimal("residual_value"), result.getInt("useful_life_months"),
                        result.getString("accumulated_depreciation_account_id"),
                        result.getString("depreciation_expense_account_id"), result.getBigDecimal("posted_amount")
                ),
                companyId
        );

        int created = 0;
        BigDecimal total = ZERO;
        YearMonth firstMonth = YearMonth.from(firstFullMonth(year.startsOn()));
        for (DepreciationAsset asset : assets) {
            YearMonth start = YearMonth.from(asset.acquiredOn().plusMonths(1).withDayOfMonth(1));
            if (start.isBefore(firstMonth)) start = firstMonth;
            YearMonth end = YearMonth.from(throughDate);
            BigDecimal depreciableAmount = asset.cost().subtract(asset.residualValue());
            BigDecimal monthlyAmount = depreciableAmount.divide(
                    BigDecimal.valueOf(asset.usefulLifeMonths()), 4, RoundingMode.HALF_UP
            );
            BigDecimal posted = asset.postedAmount();
            for (YearMonth period = start; !period.isAfter(end); period = period.plusMonths(1)) {
                LocalDate periodStart = period.atDay(1);
                boolean exists = jdbc.queryForObject("""
                        SELECT COUNT(*) FROM charvix_one.asset_depreciation_entries
                        WHERE asset_id = ? AND company_id = ? AND period_start = ?
                        """, Integer.class, asset.id(), companyId, periodStart) == 1;
                if (exists) continue;

                long elapsedMonths = ChronoUnit.MONTHS.between(
                        YearMonth.from(startFor(asset.acquiredOn())), period
                ) + 1;
                BigDecimal expected = monthlyAmount.multiply(BigDecimal.valueOf(elapsedMonths))
                        .min(depreciableAmount).setScale(4, RoundingMode.HALF_UP);
                BigDecimal amount = expected.subtract(posted).max(ZERO).setScale(4, RoundingMode.HALF_UP);
                if (amount.signum() <= 0) continue;

                String reference = "FA-DEP-" + asset.id().substring(0, 8).toUpperCase() +
                        "-" + period.toString().replace("-", "");
                String journalId = UUID.randomUUID().toString();
                insertJournal(companyId, year, user.getId(), journalId, reference, periodStart,
                        "Depreciation · " + asset.assetNumber() + " · " + asset.name(),
                        asset.depreciationExpenseAccountId(), asset.accumulatedDepreciationAccountId(), amount,
                        "Depreciation expense", "Accumulated depreciation");
                jdbc.update("""
                        INSERT INTO charvix_one.asset_depreciation_entries
                            (id, company_id, asset_id, financial_year_id, period_start, amount, journal_entry_id, created_by)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """, UUID.randomUUID().toString(), companyId, asset.id(), year.id(), periodStart,
                        amount, journalId, user.getId());
                writeAudit(companyId, user.getId(), "fixed-asset.depreciation-posted", Map.of(
                        "assetId", asset.id(), "periodStart", periodStart, "amount", amount, "journalId", journalId
                ));
                posted = posted.add(amount);
                total = total.add(amount);
                created++;
            }
        }
        return new DepreciationRunResult(created, total, throughDate, depreciationEntries(sessionToken, companyId));
    }

    @Transactional
    public AssetSummary dispose(
            String sessionToken, String companyId, String assetId, DisposalRequest request
    ) {
        AuthUser user = requireMembership(sessionToken, companyId);
        lockCompany(companyId);
        FinancialYear year = activeYear(companyId);
        LocalDate disposedOn = request.disposedOn();
        BigDecimal proceeds = money(request.proceeds());
        if (disposedOn.isBefore(year.startsOn()) || disposedOn.isAfter(year.endsOn()) ||
                disposedOn.isAfter(LocalDate.now())) {
            throw new AssetConflictException("Disposal date must be within the active financial year and cannot be in the future.");
        }
        if (proceeds.signum() < 0) throw new AssetConflictException("Disposal proceeds cannot be negative.");

        List<DisposalAsset> assets = jdbc.query("""
                SELECT a.id, a.asset_number, a.name, a.acquired_on, a.cost,
                       a.accumulated_depreciation_account_id, a.asset_account_id,
                       COALESCE(SUM(d.amount), 0) AS accumulated_depreciation
                FROM charvix_one.fixed_assets a
                LEFT JOIN charvix_one.asset_depreciation_entries d
                  ON d.asset_id = a.id AND d.company_id = a.company_id
                WHERE a.id = ? AND a.company_id = ?
                GROUP BY a.id
                """, (row, n) -> new DisposalAsset(
                row.getString("id"), row.getString("asset_number"), row.getString("name"),
                row.getObject("acquired_on", LocalDate.class), row.getBigDecimal("cost"),
                row.getString("accumulated_depreciation_account_id"), row.getString("asset_account_id"),
                row.getBigDecimal("accumulated_depreciation")
        ), assetId, companyId);
        if (assets.isEmpty()) throw new AssetConflictException("Fixed asset not found.");
        DisposalAsset asset = assets.getFirst();
        if (disposedOn.isBefore(asset.acquiredOn())) {
            throw new AssetConflictException("Disposal date cannot be before the acquisition date.");
        }

        LocalDate firstDepreciationMonth = firstFullMonth(year.startsOn());
        LocalDate throughDisposalPeriod = disposedOn.equals(disposedOn.withDayOfMonth(disposedOn.lengthOfMonth()))
                ? disposedOn.withDayOfMonth(1)
                : disposedOn.withDayOfMonth(1).minusMonths(1);
        if (!throughDisposalPeriod.isBefore(firstDepreciationMonth)) {
            runDepreciation(sessionToken, companyId, throughDisposalPeriod);
        }
        LocalDate latestPostedDepreciation = jdbc.queryForObject("""
                SELECT MAX(period_start) FROM charvix_one.asset_depreciation_entries
                WHERE asset_id = ? AND company_id = ?
                """, LocalDate.class, assetId, companyId);
        if (latestPostedDepreciation != null && latestPostedDepreciation.isAfter(throughDisposalPeriod)) {
            throw new AssetConflictException(
                    "Reverse depreciation posted after the disposal period before disposing of this asset."
            );
        }
        BigDecimal accumulated = jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM charvix_one.asset_depreciation_entries
                WHERE asset_id = ? AND company_id = ?
                """, BigDecimal.class, assetId, companyId);
        BigDecimal bookValue = asset.cost().subtract(accumulated).max(ZERO).setScale(4, RoundingMode.HALF_UP);
        BigDecimal gainLoss = proceeds.subtract(bookValue).setScale(4, RoundingMode.HALF_UP);
        if (proceeds.signum() > 0) {
            requireFundingAccount(companyId, request.proceedsAccountId());
        }
        if (gainLoss.signum() > 0) {
            requireAccount(companyId, request.gainAccountId(), "REVENUE",
                    "Choose an active revenue account for the disposal gain.");
        } else if (gainLoss.signum() < 0) {
            requireAccount(companyId, request.lossAccountId(), "EXPENSE",
                    "Choose an active expense account for the disposal loss.");
        }

        String reference = "FA-DSP-" + asset.id().substring(0, 8).toUpperCase();
        String journalId = UUID.randomUUID().toString();
        insertDisposalJournal(companyId, year, user.getId(), journalId, reference, disposedOn,
                asset, accumulated, bookValue, proceeds, gainLoss, request);
        String disposalId = UUID.randomUUID().toString();
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.asset_disposals
                        (id, company_id, asset_id, disposed_on, proceeds, book_value, gain_loss,
                         proceeds_account_id, journal_entry_id, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, disposalId, companyId, asset.id(), disposedOn, proceeds, bookValue, gainLoss,
                    proceeds.signum() > 0 ? request.proceedsAccountId() : null, journalId, user.getId());
        } catch (DuplicateKeyException duplicate) {
            throw new AssetConflictException("This fixed asset has already been disposed.");
        }
        writeAudit(companyId, user.getId(), "fixed-asset.disposed", Map.of(
                "assetId", asset.id(), "disposedOn", disposedOn, "proceeds", proceeds,
                "bookValue", bookValue, "gainLoss", gainLoss, "journalId", journalId
        ));
        return list(sessionToken, companyId).stream()
                .filter(row -> row.id().equals(asset.id()))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Disposed asset could not be reloaded."));
    }

    private void insertDisposalJournal(
            String companyId, FinancialYear year, String userId, String journalId, String reference,
            LocalDate date, DisposalAsset asset, BigDecimal accumulated, BigDecimal bookValue,
            BigDecimal proceeds, BigDecimal gainLoss, DisposalRequest request
    ) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_entries
                        (id, company_id, financial_year_id, reference, entry_date, description, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, journalId, companyId, year.id(), reference, date,
                    "Disposal of " + asset.assetNumber() + " · " + asset.name(), userId);
        } catch (DuplicateKeyException duplicate) {
            throw new AssetConflictException("A disposal journal for this asset already exists.");
        }
        if (accumulated.signum() > 0) {
            insertJournalLine(companyId, journalId, asset.accumulatedDepreciationAccountId(),
                    "Remove accumulated depreciation", accumulated, ZERO);
        }
        if (proceeds.signum() > 0) {
            insertJournalLine(companyId, journalId, request.proceedsAccountId(),
                    "Disposal proceeds", proceeds, ZERO);
        }
        if (gainLoss.signum() < 0) {
            insertJournalLine(companyId, journalId, request.lossAccountId(),
                    "Loss on asset disposal", gainLoss.abs(), ZERO);
        }
        insertJournalLine(companyId, journalId, asset.assetAccountId(),
                "Remove asset cost", ZERO, asset.cost());
        if (gainLoss.signum() > 0) {
            insertJournalLine(companyId, journalId, request.gainAccountId(),
                    "Gain on asset disposal", ZERO, gainLoss);
        }
    }

    private void insertJournalLine(
            String companyId, String journalId, String accountId, String description,
            BigDecimal debit, BigDecimal credit
    ) {
        jdbc.update("""
                INSERT INTO charvix_one.journal_lines
                    (id, company_id, journal_entry_id, account_id, description, debit, credit)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID().toString(), companyId, journalId, accountId, description, debit, credit);
    }

    private void insertJournal(
            String companyId, FinancialYear year, String userId, String journalId, String reference,
            LocalDate entryDate, String description, String debitAccountId, String creditAccountId,
            BigDecimal amount, String debitDescription, String creditDescription
    ) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.journal_entries
                        (id, company_id, financial_year_id, reference, entry_date, description, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, journalId, companyId, year.id(), reference, entryDate, description, userId);
        } catch (DuplicateKeyException duplicate) {
            throw new AssetConflictException("A journal entry for this asset period already exists.");
        }
        jdbc.update("""
                INSERT INTO charvix_one.journal_lines
                    (id, company_id, journal_entry_id, account_id, description, debit, credit)
                VALUES (?, ?, ?, ?, ?, ?, 0), (?, ?, ?, ?, ?, 0, ?)
                """,
                UUID.randomUUID().toString(), companyId, journalId, debitAccountId, debitDescription, amount,
                UUID.randomUUID().toString(), companyId, journalId, creditAccountId, creditDescription, amount
        );
    }

    private void requireAccount(String companyId, String accountId, String type, String message) {
        Integer valid = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = ? AND is_active = TRUE
                """, Integer.class, accountId, companyId, type);
        if (valid == null || valid != 1) throw new AssetConflictException(message);
    }

    private void requireFundingAccount(String companyId, String accountId) {
        Integer valid = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type IN ('ASSET', 'LIABILITY') AND is_active = TRUE
                """, Integer.class, accountId, companyId);
        if (valid == null || valid != 1) {
            throw new AssetConflictException("Choose an active asset or liability account to fund the acquisition.");
        }
    }

    private void requireAccumulatedDepreciationAccount(String companyId, String accountId) {
        Integer valid = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.accounts
                WHERE id = ? AND company_id = ? AND account_type = 'ASSET'
                  AND is_active = TRUE AND is_cash_bank = FALSE
                """, Integer.class, accountId, companyId);
        if (valid == null || valid != 1) {
            throw new AssetConflictException("Choose an active non-cash asset account for accumulated depreciation.");
        }
    }

    private AuthUser requireMembership(String sessionToken, String companyId) {
        AuthUser user = authService.findSessionUser(sessionToken)
                .orElseThrow(UnauthenticatedException::new);
        Integer membership = jdbc.queryForObject("""
                SELECT COUNT(*) FROM charvix_one.company_memberships
                WHERE user_id = ? AND company_id = ? AND status = 'active'
                """, Integer.class, user.getId(), companyId);
        if (membership == null || membership != 1) throw new AssetAccessDeniedException();
        return user;
    }

    private void lockCompany(String companyId) {
        jdbc.queryForObject(
                "SELECT id FROM charvix_one.companies WHERE id = ? FOR UPDATE",
                String.class,
                companyId
        );
    }

    private FinancialYear activeYear(String companyId) {
        List<FinancialYear> years = jdbc.query("""
                SELECT id, starts_on, ends_on FROM charvix_one.financial_years
                WHERE company_id = ? AND status = 'active'
                """,
                (result, row) -> new FinancialYear(
                        result.getString("id"),
                        result.getObject("starts_on", LocalDate.class),
                        result.getObject("ends_on", LocalDate.class)
                ),
                companyId
        );
        if (years.size() != 1) throw new AssetConflictException("An active financial year is required.");
        return years.getFirst();
    }

    private LocalDate firstFullMonth(LocalDate date) {
        YearMonth month = YearMonth.from(date);
        return (date.getDayOfMonth() == 1 ? month : month.plusMonths(1)).atDay(1);
    }

    private LocalDate startFor(LocalDate acquiredOn) {
        return acquiredOn.plusMonths(1).withDayOfMonth(1);
    }

    private BigDecimal money(BigDecimal value) {
        return value.setScale(4, RoundingMode.HALF_UP);
    }

    private void writeAudit(String companyId, String userId, String event, Map<String, ?> details) {
        try {
            jdbc.update("""
                    INSERT INTO charvix_one.audit_events (company_id, actor_user_id, event_type, details)
                    VALUES (?, ?, ?, ?)
                    """, companyId, userId, event, objectMapper.writeValueAsString(details));
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not record fixed-asset audit details.", impossible);
        }
    }

    public record CreateAssetRequest(
            String assetNumber, String name, LocalDate acquiredOn, BigDecimal cost, BigDecimal residualValue,
            int usefulLifeMonths, String assetAccountId, String accumulatedDepreciationAccountId,
            String depreciationExpenseAccountId, String fundingAccountId
    ) {}
    private record DisposalAsset(
            String id, String assetNumber, String name, LocalDate acquiredOn, BigDecimal cost,
            String accumulatedDepreciationAccountId, String assetAccountId, BigDecimal accumulatedDepreciation
    ) {}
    public record AssetSummary(
            String id, String assetNumber, String name, LocalDate acquiredOn, BigDecimal cost,
            BigDecimal residualValue, int usefulLifeMonths, String assetAccountId, String assetAccount,
            String accumulatedDepreciationAccountId, String accumulatedDepreciationAccount,
            String depreciationExpenseAccountId, String depreciationExpenseAccount,
            String fundingAccountId, String fundingAccount, BigDecimal accumulatedDepreciation, BigDecimal bookValue,
            LocalDate disposedOn, BigDecimal disposalProceeds, String disposalJournalId, boolean disposed
    ) {}
    public record DepreciationSummary(
            String id, String assetId, String assetNumber, String assetName, LocalDate periodStart,
            BigDecimal amount, String journalEntryId, String journalReference
    ) {}
    public record DepreciationRunResult(
            int entriesCreated, BigDecimal totalAmount, LocalDate throughDate, List<DepreciationSummary> entries
    ) {}
    public record DisposalRequest(
            LocalDate disposedOn, BigDecimal proceeds, String proceedsAccountId,
            String gainAccountId, String lossAccountId
    ) {}

    private record FinancialYear(String id, LocalDate startsOn, LocalDate endsOn) {}
    private record DepreciationAsset(
            String id, String assetNumber, String name, LocalDate acquiredOn, BigDecimal cost,
            BigDecimal residualValue, int usefulLifeMonths, String accumulatedDepreciationAccountId,
            String depreciationExpenseAccountId, BigDecimal postedAmount
    ) {}

    public static class UnauthenticatedException extends RuntimeException {}
    public static class AssetAccessDeniedException extends RuntimeException {}
    public static class AssetConflictException extends RuntimeException {
        public AssetConflictException(String message) { super(message); }
    }
}
