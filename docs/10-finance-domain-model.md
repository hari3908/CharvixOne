# 10 – Finance Domain Model

## Core entities

| Entity | Purpose |
|---|---|
| Company | Legal entity whose books are maintained |
| FinancialYear | Accounting period for a company |
| AccountGroup | Classification of ledgers |
| Ledger | Individual account |
| Voucher | Business document representing an accounting event |
| VoucherLine | Debit/credit line entered on a voucher |
| JournalEntry | Posted accounting record |
| JournalLine | Debit/credit line in the posted journal |
| CostCentre | Optional cost allocation dimension |
| TaxCode | Versioned tax treatment/configuration |
| BankAccount | Company bank account |
| Reconciliation | Matching of book entries with bank statement lines |
| AuditEvent | Record of significant user/system action |

## Voucher lifecycle

Typical states:
- Draft
- Submitted (if approval is enabled)
- Approved
- Posted
- Rejected
- Cancelled (only where permitted before posting)
- Reversed (posted effect corrected through a reversal)

The exact transitions must be defined in a state machine and tested.

## Ledger balance

A ledger balance is derived from posted journal lines within the relevant company, period, and date range, with opening balance and account nature taken into account.

## Reports

- Day Book
- Cash Book
- Bank Book
- Ledger Statement
- Receivables and Payables
- Trial Balance
- Profit & Loss
- Balance Sheet
- Cash Flow

Report definitions must state whether they include opening balances, unadjusted entries, closing entries, and selected date boundaries.
