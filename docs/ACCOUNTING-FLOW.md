# Accounting blueprint

**Status:** The accounting core and finance MVP are implemented. Sales includes quotes/conversion, tax-exclusive invoices, recurring schedules, receipts/refunds, credit notes, advances, receivables, and a tax register. Purchasing includes suppliers, orders linked to bills, payments, supplier returns, payables, and a purchase tax register. Banking supports manual/CSV statement imports, exact-amount reconciliation, and duplicate-file protection. Company tax codes/rates post to configured ledger accounts. Tax filing, e-invoicing, and statutory submissions are excluded. This document replaces the earlier two-account bookkeeping prototype notes. The requirements source is `Accounting application design.pdf`; the active phase sequence and chosen architecture are in `PRODUCT-ROADMAP.md`.

## Full accounting design scope

- Chart of accounts for assets, liabilities, capital, income, and expenses.
- Journal vouchers and other accounting entries, with balanced double-entry ledger postings.
- Financial statements and operational reports: profit and loss, balance sheet, trial balance, general ledger, cash flow, day book, sales/purchase registers, receivables, payables, inventory, GST, and TDS.
- Dashboard summaries for revenue, expenses, profit, cash/bank, receivables, payables, cash flow, overdue invoices, and tax position.
- Company, branch, and financial-year context, with business data isolated by tenant.

## Delivery order

The accounting engine and core reports are implemented. Sales, purchasing, banking, configurable tax, inventory, fixed assets and disposals, budgets, project/cost-centre accounting, jurisdiction-neutral payroll, and a user-isolated personal-finance MVP are delivered. Tax registers summarize posted invoices/bills and credit/return reversals for a selected date range; they are preparation reports, not filing outputs. Inventory purchase lines debit the configured inventory asset account, and inventory sales lines post moving weighted-average cost to cost of goods sold. Credit-card tracking, personal transaction CSV import/export, recurring transactions, and reminders are implemented. Loans/EMIs, account-level imports/exports, tenant administration, approvals, and statutory tax submissions remain planned or provider-dependent. The UI must not present placeholder prototype data as posted financial activity.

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
- Sales documents are company-scoped and use tenant-aware foreign keys. Quotes can be sent, accepted, and converted into invoices; recurring templates issue invoices on demand. Tax-exclusive line prices support configurable tax codes, with tax included in receivables and posted to liability accounts. Credit notes reverse the proportional tax amount. Generic journal reversal is prevented for sales-source entries.
- Purchasing supports suppliers, purchase orders linked to bills, tax-inclusive payables, supplier payments, and supplier returns that reverse bill expense/input tax and reduce unpaid balances. Banking supports manual statement entry, CSV imports with strict row validation and exact-file duplicate protection, and matching to exact-value posted journal lines.
- Tax registers show taxable amounts and tax for posted invoices/bills and aggregate credit-note/return reversals. The current UI supports one line per invoice, quote, recurring schedule, purchase order, and purchase bill. Tax filing and other jurisdictional submissions are intentionally excluded.

Source-document links and richer currency/rounding controls remain planned for the sales, purchasing, and multi-currency workflows that require them.

## Domain guardrails

- Treat posted financial entries as balanced ledger transactions; derive statements from ledger data rather than independent editable totals.
- Use database transactions and audit history for postings and corrections.
- Apply tenant and financial-year scope consistently to entries, source documents, and reports.
- Make tax rates, thresholds, and filing integrations jurisdiction-aware and subject to review; actual GST filing/e-invoicing requires authorized providers.
- Sales and purchase tax codes are company-scoped; each code records its scope, rate, and posting account. Posted lines retain the applied rate, amount, and account so later code changes do not rewrite historical document totals.
- Amounts are stored to four decimal places; display formatting follows the company currency. Define configurable currency precision and approval rules before adding workflows that require them.
