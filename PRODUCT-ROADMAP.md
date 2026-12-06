# CharvixOne

CharvixOne is being rebuilt as a responsive accounting and personal-finance platform based on `docs/Accounting application design.pdf`. The document defines 22 modules across business accounting and personal finance. This roadmap replaces the previous landing-page-first delivery sequence.

**Current delivery:** Phases 1 and 2 are in place, Phase 3 accounting core is complete, and the Phase 4 sales/receivables MVP is complete. It includes company-scoped customers, quotes, posted invoices, recurring invoice schedules, receipts/refunds, credit notes, customer advances/applications, and an outstanding receivables report connected to the double-entry ledger. Tax calculation and richer sales reporting remain deferred; purchasing, inventory, and personal-finance modules remain planned.

## Architecture

- **Web:** React, TypeScript, Vite, and Material UI in `apps/web`; responsive web/PWA, not a native mobile app.
- **Backend:** Java 21 and Spring Boot in `apps/service`, organized as a modular monolith with Spring Security, Spring Data JPA, and Flyway.
- **Database:** retain the configured PostgreSQL/Supabase database and `DATABASE_URL`; do not reset existing tables or records. The service adds versioned auth and module migrations and validates, rather than automatically changing, the schema.
- **Design:** responsive finance workspace with a warm cream-and-coral visual system, accessible tables and forms, and mobile layouts. Product illustrations are original CSS/SVG compositions; external product imagery is not required.

The previous Node API remains on disk for reference but is no longer an active workspace or started by the root scripts. Its migrations and demo-user seed are not part of the new service.

## Delivery phases

0. **Inventory and architecture:** map the PDF workflows, review schema/data compatibility, define tenancy, API contracts, visual tokens, and non-destructive migration/rollback rules.
1. **General authentication and app shell:** email/password registration, login, logout, session handling, and responsive protected workspace; no social/enterprise SSO initially.
2. **Company foundation and dashboard:** company, branch, financial year, workspace separation, user membership, role/access foundations, audit history, and dashboard structure. Implemented: additive PostgreSQL migration V2, authenticated `GET/POST /v1/companies`, initial owner setup, and workspace dashboard shell.
3. **Accounting core (complete):** company-specific chart of accounts, balanced journals and audited reversals, financial-year close with income/expense transfer into retained earnings and automatic next-year setup, opening balance carry-forward, ledger, trial balance, profit-and-loss, balance-sheet and cash-flow statements, and responsive dashboard summaries. Source-document links and richer currency/rounding controls will be added alongside the sales, purchasing, and multi-currency workflows that need them.
4. **Sales and receivables (MVP complete):** customer records, quotes and conversion, posted invoices, recurring invoice schedules, receipts/refunds, credit notes, customer advances/applications, and open receivables. Tax calculation and richer sales registers/reports are deferred for the enhancement phase.
5. **Purchasing, vendors, and banking:** purchase orders/bills/returns, vendor balances/payments, bank/cash accounts, transfers, statement imports, and reconciliation.
6. **Tax workflows:** configurable GST and TDS rules, registers, and report preparation; filing/e-invoicing requires authorized providers and verified compliance rules.
7. **Operations and planning:** inventory, warehouses/valuation, fixed assets, budgets, project/cost-centre accounting, and payroll.
8. **Personal finance and automation:** isolated personal accounts, income/expenses, budgets, cards, loans/EMIs, savings, net worth/goals, reminders, recurring work, imports/exports, and prioritized integrations.
9. **Mobile readiness and production hardening:** responsive/PWA workflows, supported offline drafts/sync, accessibility, performance, backups, monitoring, deployment, and end-to-end acceptance.

Every phase requires reviewed acceptance criteria, API boundaries, additive migrations, and focused automated tests before dependent work proceeds. All 22 modules in the supplied design are included in this sequence.

## Local development

1. Install Node dependencies with `npm install` and Java 21. The checked-in Maven Wrapper downloads the pinned Maven distribution automatically.
2. Keep the existing project-root `.env` and its `DATABASE_URL` unchanged. The service runner reads it without printing credentials and maps the PostgreSQL URI to JDBC settings in process memory.
3. Apply the additive auth migration with `npm run db:migrate`.
4. Start the new service and responsive web app with `npm run dev`. The web app runs at `http://127.0.0.1:5174`; the API listens on port `3000`.

The old API's tables and records are not deleted or seeded into the new schema. Any data adoption must be reviewed as a separate, explicit migration.
