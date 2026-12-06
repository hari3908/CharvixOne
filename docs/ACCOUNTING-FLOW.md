# Accounting blueprint

**Status:** Phase 3 accounting core and the Phase 4 sales/receivables MVP are complete. Sales includes customers, quotes and conversion, posted invoices, recurring invoice schedules, receipts/refunds, credit notes, customer advances/applications, and open receivables. Tax calculation and richer sales reporting are deferred. This document replaces the earlier two-account bookkeeping prototype notes. The requirements source is `Accounting application design.pdf`; the active phase sequence and chosen architecture are in `PRODUCT-ROADMAP.md`.

## Full accounting design scope

- Chart of accounts for assets, liabilities, capital, income, and expenses.
- Journal vouchers and other accounting entries, with balanced double-entry ledger postings.
- Financial statements and operational reports: profit and loss, balance sheet, trial balance, general ledger, cash flow, day book, sales/purchase registers, receivables, payables, inventory, GST, and TDS.
- Dashboard summaries for revenue, expenses, profit, cash/bank, receivables, payables, cash flow, overdue invoices, and tax position.
- Company, branch, and financial-year context, with business data isolated by tenant.

## Delivery order

The accounting engine and reports are Phase 3. The Phase 4 sales/receivables MVP is complete; purchasing/vendors/banking follow in Phase 5, and GST/TDS workflows in Phase 6. Inventory, fixed assets, budgets, project accounting, payroll, and personal finance follow in later phases. The UI must not present placeholder prototype data as posted financial activity.

## Delivered foundation

- V3 adds company-scoped accounts, journal entries, and journal lines with database constraints, tenant-aware foreign keys, and numeric amounts at four decimal places.
- A new company receives a starter chart covering assets, liabilities, equity, revenue, and expenses. Existing companies initialize the same chart idempotently when their workspace is opened.
- Company members can add accounts, post balanced multi-line journals, review account ledgers, and view a trial balance for the active financial year.
- Profit-and-loss reports show revenue, expenses, and net profit for the active financial year. Balance sheets show cumulative assets, liabilities, equity, and unclosed accumulated earnings through the active financial-year end, with an explicit balanced indicator.
- The cash-flow report groups net movement per journal across cash/bank accounts, avoiding grossing up transfers between those accounts. It reports opening cash, monthly inflows/outflows, net change, and closing cash.
- Reversals post an audited, opposite journal in the active financial year while preserving the original entry. An original entry can only be reversed once; year-close and reversal entries are not themselves reversible.
- Financial-year close is allowed only after the year ends. It checks the period totals, transfers the income/expense balances to retained earnings, marks the year closed, and opens the next year in one transaction. Balance-sheet accounts and account ledgers carry their cumulative balances forward.
- Revenue, expenses, net profit, and cash/bank dashboard totals are calculated from posted ledger lines; no sample financial activity is inserted.
- All accounting routes enforce a valid session and active company membership. Each posting is transactional and creates an audit event.
- Phase 4 sales documents are company-scoped and use tenant-aware foreign keys. Quotes can be sent, accepted, and converted into invoices; recurring templates issue invoices on demand. Invoices post receivables against selected revenue accounts; receipts post cash/bank debits and receivables credits; refunds, credit notes, and customer advance applications update the balance with their own journal/document records. Partial balances, refund limits, advance ownership, and payment limits are enforced transactionally. Generic journal reversal is prevented for sales-source entries. The current UI supports one line per sales document; tax and richer sales reporting are deferred.

Source-document links and richer currency/rounding controls remain planned for the sales, purchasing, and multi-currency workflows that require them.

## Domain guardrails

- Treat posted financial entries as balanced ledger transactions; derive statements from ledger data rather than independent editable totals.
- Use database transactions and audit history for postings and corrections.
- Apply tenant and financial-year scope consistently to entries, source documents, and reports.
- Make tax rates, thresholds, and filing integrations jurisdiction-aware and subject to review; actual GST filing/e-invoicing requires authorized providers.
- Amounts are stored to four decimal places; display formatting follows the company currency. Define configurable currency precision and approval rules before adding workflows that require them.
