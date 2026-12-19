# CharvixOne

CharvixOne is being rebuilt as a responsive accounting and personal-finance platform based on `docs/Accounting application design.pdf`. The document defines 22 modules across business accounting and personal finance. This roadmap replaces the previous landing-page-first delivery sequence.

**Current delivery:** Phases 1 and 2 are in place, Phase 3 accounting core is complete, and the sales/receivables, purchasing, banking, tax-register, inventory, monthly budgeting, fixed-asset, project/cost-centre, jurisdiction-neutral payroll, and personal-finance MVPs are delivered. Inventory includes company-scoped items and warehouses, purchase/sale stock posting, moving weighted-average costing, stock transfers, count adjustments, and stock-aware customer and supplier returns. Fixed assets include acquisition posting, asset-register book values, repeat-safe straight-line depreciation, and disposal journals that clear accumulated depreciation and recognize proceeds and gain/loss. Project/cost-centre allocations are supported on journal lines and in reports. Payroll supports employee records, user-entered gross pay/deductions, ledger posting, and payment posting; it does not calculate jurisdictional statutory deductions or file returns. Personal finance includes isolated accounts, transactions, budgets, savings goals, net-worth reporting, credit-card tracking, user-triggered recurring entries and reminders, reducing-balance loan/EMI tracking, and transaction CSV import/export. Production hardening remains in progress.

## Architecture

- **Web:** React, TypeScript, Vite, and Material UI in `apps/web`; responsive web/PWA, not a native mobile app.
- **Backend:** Java 21 and Spring Boot in `apps/service`, organized as a modular monolith with Spring Security, Spring Data JPA, and Flyway.
- **Database:** local development uses the installed PostgreSQL server through `DATABASE_URL`; hosted environments can use any compatible PostgreSQL service. Flyway migrations are additive and Hibernate validates, rather than automatically changing, the schema. Existing tables and records are retained.
- **Design:** responsive finance workspace with a warm cream-and-coral visual system, accessible tables and forms, and mobile layouts. Product illustrations are original CSS/SVG compositions; external product imagery is not required.

The previous Node API remains on disk for reference but is no longer an active workspace or started by the root scripts. Its migrations and demo-user seed are not part of the new service.

## Delivery phases

0. **Inventory and architecture:** map the PDF workflows, review schema/data compatibility, define tenancy, API contracts, visual tokens, and non-destructive migration/rollback rules.
1. **General authentication and app shell:** email/password registration, login, logout, session handling, and responsive protected workspace; no social/enterprise SSO initially.
2. **Company foundation and dashboard:** company, branch, financial year, workspace separation, user membership, role/access foundations, audit history, and dashboard structure. Implemented: additive PostgreSQL migration V2, authenticated `GET/POST /v1/companies`, initial owner setup, and workspace dashboard shell.
3. **Accounting core (complete):** company-specific chart of accounts, balanced journals and audited reversals, financial-year close with income/expense transfer into retained earnings and automatic next-year setup, opening balance carry-forward, ledger, trial balance, profit-and-loss, balance-sheet and cash-flow statements, and responsive dashboard summaries. Source-document links and richer currency/rounding controls will be added alongside the sales, purchasing, and multi-currency workflows that need them.
4. **Sales and receivables (MVP complete):** customer records, quotes and conversion, posted invoices, recurring invoice schedules, receipts/refunds, credit notes, customer advances/applications, open receivables, configurable sales tax, and a sales tax register.
5. **Purchasing, vendors, and banking (finance MVP delivered):** suppliers, purchase orders linked to bills, supplier payments and returns, payables, bank/cash account setup, manual and CSV statement entry, and exact-amount reconciliation. Transfers and richer vendor credit handling remain future enhancements.
6. **Tax workflows (register MVP delivered):** configurable company tax codes, tax-inclusive sales/purchase posting, credit/return reversals, and date-filtered sales/purchase tax registers. GST/TDS filing, e-invoicing, and statutory submissions require verified jurisdictional rules and authorized providers and remain out of scope.
7. **Operations and planning (MVPs delivered):** item and warehouse tracking, weighted-average stock valuation, purchase/sale ledger integration, warehouse transfers, stock counts and adjustments, customer/supplier return restocking, financial-year monthly budgets with actual-versus-budget reporting, company-scoped fixed-asset acquisition, straight-line depreciation and disposal journals, project/cost-centre journal allocation and reporting, and jurisdiction-neutral employee/payroll processing with manual deductions and payment posting.
8. **Personal finance and automation (in progress):** isolated personal accounts, income/expenses, personal budgets, savings goals, net worth, monthly recurring transactions, due-date reminders, credit cards, reducing-balance loans/EMIs, and transaction CSV import/export are delivered. Recurrences, reminders, and loan payments are user-triggered; there is no background posting or external notification. Account-level data import/export and broader reconciliation remain planned.
9. **Mobile readiness and production hardening (in progress):** responsive layouts and an installable PWA shell with static-asset caching are delivered; authenticated API responses and financial writes remain online-only until a sync/conflict design is approved. Accessibility, performance, backup/restore drills, monitoring, deployment, and end-to-end acceptance remain open.

Every phase requires reviewed acceptance criteria, API boundaries, additive migrations, and focused automated tests before dependent work proceeds. All 22 modules in the supplied design are included in this sequence.

## Local development

1. Install Node dependencies with `npm install` and Java 21. The checked-in Maven Wrapper downloads the pinned Maven distribution automatically.
2. Keep the existing project-root `.env` and its `DATABASE_URL` unchanged. The service runner reads it without printing credentials and maps the PostgreSQL URI to JDBC settings in process memory.
3. Apply the additive service migrations with `npm run db:migrate`.
4. Start the new service and responsive web app with `npm run dev`. The web app runs at `http://127.0.0.1:5174`; the API listens on port `3000`.
5. To populate an isolated local example workspace, run `npm run seed:samples --workspace @charvix/service`. The local-only seeder uses authenticated APIs and is safe to rerun. Default demo login: `demo@charvix.one` / `CharvixDemo!2026`; change these with `CHARVIX_DEMO_EMAIL` and `CHARVIX_DEMO_PASSWORD` before first use if preferred.

The old API's tables and records are not deleted or seeded into the new schema. Any data adoption must be reviewed as a separate, explicit migration.
