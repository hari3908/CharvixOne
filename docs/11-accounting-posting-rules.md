# 11 – Accounting Posting Rules

## Double-entry invariant

For every posted voucher, total debit must equal total credit in the company's base currency, subject to the defined precision and rounding policy.

## Posting sequence

![Voucher posting flow](../images/voucher-posting-flow.svg)

1. Load the voucher and its lines.
2. Verify tenant, company, user permissions, and financial period.
3. Validate voucher state and duplicate/idempotency key.
4. Validate ledger availability and account restrictions.
5. Validate debit/credit totals and currency/rounding rules.
6. Apply approval requirements.
7. In one database transaction, create journal header and journal lines, mark voucher posted, and record audit event/outbox event.
8. Commit only if all operations succeed.

## Immutability

- Drafts may be edited subject to permissions.
- Posted journal entries must not be edited or deleted.
- Corrections use reversal entries and replacement entries.
- Preserve original voucher and reversal references.
- Audit who initiated, approved, posted, and reversed each transaction.

## Monetary representation

Use PostgreSQL `NUMERIC` with an explicitly selected precision/scale. Never use binary floating-point types for accounting amounts. Define:
- Currency minor units and rounding mode.
- Base currency and transaction currency.
- Exchange-rate precision.
- Tax rounding rules.
- Treatment of rounding differences.

## Concurrency and duplicate prevention

- Use database constraints for uniqueness.
- Use optimistic locking or appropriate row locking for state transitions.
- Use idempotency keys for retried API writes.
- Ensure two simultaneous requests cannot post the same voucher twice.

## Reconciliation

Build automated checks that compare:
- Voucher totals against journal totals.
- Ledger balances against journal aggregation.
- Trial balance debit/credit totals.
- Cached summaries against authoritative journal data.
