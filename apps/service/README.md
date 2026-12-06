# Charvix service

This Spring Boot modular-monolith slice implements generic email/password authentication, the company foundation, and the accounting core. Authentication endpoints are `/v1/auth/register`, `/v1/auth/login`, `/v1/auth/logout`, and `/v1/auth/session`. Successful register/login/session responses use `{ "user": { "id": "...", "email": "..." } }`. Register returns 201; login and session return 200; logout returns 204. Unauthenticated session requests return 401. Authentication errors do not reveal whether an email exists.

Authenticated company endpoints are `GET /v1/companies` (list the signed-in user's active memberships) and `POST /v1/companies` (create a company, head-office branch, active financial year, OWNER membership, and audit event atomically). Company requests use the same opaque session cookie and return 401 without a valid session. Flyway V2 adds the company foundation tables; it is additive and does not change existing records.

Company accounting endpoints use `/v1/companies/{companyId}`: `GET/POST /accounts`, `POST /accounts/initialize`, `GET/POST /journals`, `POST /journals/{journalId}/reverse`, `GET /accounts/{accountId}/ledger`, `GET /financial-year`, `POST /financial-year/close`, and `GET /reports/trial-balance`, `/reports/profit-and-loss`, `/reports/balance-sheet`, and `/reports/cash-flow`. Access requires an active company membership. New companies receive a starter chart; existing workspaces initialize it idempotently when opened. Journal posts must be balanced, use active company accounts, and fall within the active financial year. Reversals post an audited opposite journal without altering the source. Financial-year close is transactional, closes income and expenses into retained earnings, and creates the next active year. Flyway V3 adds the chart-of-accounts and journal tables; V4 adds year-close metadata and reversal links.

Sales endpoints are under `/v1/companies/{companyId}` and require an active membership: customer and invoice creation/listing, quotes with status changes and conversion, recurring invoice schedules with manual issuance, invoice receipts and receipt refunds, credit notes, customer advances and applications, and `/reports/receivables`. Invoice, receipt, refund, credit-note, and advance postings create balanced ledger journals transactionally; customer and invoice balances account for receipts, refunds, credits, and applied advances. Generic journal reversal is blocked for all sales-source journals so documents cannot become inconsistent. The responsive UI supports the core workflows; its invoice/quote/schedule forms currently create one line per document and do not calculate tax. Flyway V5 adds the initial sales tables and V6 adds the remaining sales workflows, without changing existing records.

Passwords use Spring Security's PBKDF2 encoder. The browser receives a random opaque, HttpOnly cookie; only its SHA-256 hash is stored in the database. Sessions expire after 30 days. The cookie uses `SameSite=Lax` and is scoped to `/v1` so it is sent to authenticated company endpoints as well as auth endpoints; login clears any legacy auth-only cookie. Set `SESSION_COOKIE_SECURE=true` behind HTTPS in production. Credentialed CORS is restricted to `APP_CORS_ALLOWED_ORIGINS` (comma-separated exact origins), defaulting to the local Vite origins on port 5174.

## Database configuration

For local development, `run.ps1` reads the existing project-root `.env` without printing its contents and maps `DATABASE_URL` to the Spring datasource settings in memory. It does not modify `.env`. Environment variables already set in the process take precedence. `API_PORT` defaults to 3000 so the existing Vite `/v1` proxy can be reused. For deployed environments, provide `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD` directly, preserving the database host, database name, and required TLS options from the existing PostgreSQL configuration.

Flyway applies additive `V1`–`V6` migrations for authentication, company setup, accounting, period close, reversals, and sales/receivables; baseline-on-migrate supports an existing non-empty database without Flyway history. Hibernate is configured to validate, not create or alter schema. Existing tables and user data are not dropped, imported, or overwritten. The application adds starter account rows only within a company through an idempotent initialization operation.

Build and run with Java 21. The checked-in Maven Wrapper downloads the pinned Maven distribution on first use:

```powershell
.\mvnw.cmd test
.\run.ps1
```

Mail verification and password reset are not implemented; no mail provider is configured.

For the hobby-tier deployment setup, see [`docs/CLOUDFLARE-RENDER-DEPLOYMENT.md`](../../docs/CLOUDFLARE-RENDER-DEPLOYMENT.md).
