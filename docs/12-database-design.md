# 12 – Database Design Principles

## Primary database

PostgreSQL is the authoritative database for local development, cloud SaaS, and on-premise deployments.

### Current local setup

- PostgreSQL host/port: `localhost:5432`
- Database: `postgres`
- Application login: `charvixone`
- Application schema: `charvix_one`
- Connection setting: `DATABASE_URL` in the ignored project-root `.env`; see `.env.example` for the non-secret template.

The database and schema are distinct: the connection URI selects the `postgres` database, while the Spring service's Flyway configuration creates and migrates the `charvix_one` schema. The local role must be able to connect to the database and create/use that schema. Keep the password only in `.env`, and URL-encode reserved characters in it when using a PostgreSQL connection URI.

The current Spring service uses Flyway migrations and configures Hibernate to validate the schema rather than create or alter it. Its tests may use H2; local application development should use PostgreSQL so database-specific behavior matches deployment. The separate `apps/api` package has its own SQL migrations and is not currently part of the root workspace workflow.

### Current Spring service schema

The active company implementation is scoped within `charvix_one`. Flyway V1–V23 define authentication and sessions, companies and financial years, accounts and journals, sales documents/receivables, supplier bills/payables, bank accounts/statement lines, company tax codes, inventory items and warehouses, stock balances and movements, transfers, adjustments, return lines, financial-year budget plans with monthly account targets, fixed assets with linked acquisition/depreciation/disposal journals, cost centres and projects with optional journal-line allocations, employees and payroll runs with linked payroll/payment journals, and separately user-scoped personal accounts, transactions, budgets, goals, settings, recurring transaction schedules, reminders, credit-card accounts, import batch fingerprints, loan schedules, EMI payment splits, and audit events. Personal finance rows are authorized by authenticated user ownership and do not use company identifiers or company journals. Recurring transactions and loan payments are posted only by explicit authenticated requests when due; there are no scheduled postings or notifications. Loan principal repayments reduce linked personal liabilities while interest and principal cash outflows are recorded against the selected asset account. Purchase and sales lines store tax-code/rate/amount snapshots; document totals include tax. `company_tax_codes` maps sales tax to a liability account and purchase tax to a non-cash asset account. Existing sales invoices and purchase bills are backfilled with their previous subtotal as their total. Banking reconciliation links statement lines to posted journal lines and prevents a journal line from being matched more than once. Payroll deductions are user-entered; the schema and service do not implement jurisdiction-specific calculations or filings.

The table groups below describe the wider target model. Names such as `ledgers`, `vouchers`, and `reconciliations` are conceptual and are not aliases for the current implemented tables.

## Main table groups

### Platform and access
- tenants
- users
- tenant_users
- roles
- permissions
- role_permissions
- user_company_access

### Company configuration
- companies
- branches
- financial_years
- currencies
- company_settings

### Accounting masters
- account_groups
- ledgers
- cost_centres
- tax_codes

### Transactions
- vouchers
- voucher_lines
- journal_entries
- journal_lines
- voucher_approvals
- bank_accounts
- bank_statement_lines
- reconciliations

### Operations
- audit_events
- attachments
- idempotency_records
- outbox_events
- report_jobs

## Key design rules

1. Use primary keys that are stable and not user-editable.
2. Add tenant and company scope to tenant/company-owned records.
3. Enforce tenant/company consistency with composite constraints where feasible.
4. Add indexes based on actual query patterns, not on every column.
5. Use `NUMERIC` for amounts.
6. Use `DATE` for accounting dates and timezone-aware timestamps for event times.
7. Use Flyway migrations; do not manually change production schemas.
8. Define retention and archival policies before data volumes become large.
9. Keep posted journal rows append-only through application permissions and controlled database access.
10. Test backups by restoring them to a separate environment.

## Illustrative schema fragment

This is a conceptual starting point, not a complete production schema:

```sql
CREATE TABLE companies (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    company_name VARCHAR(200) NOT NULL,
    base_currency CHAR(3) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);

CREATE TABLE vouchers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id UUID NOT NULL,
    company_id BIGINT NOT NULL,
    voucher_type VARCHAR(30) NOT NULL,
    voucher_number VARCHAR(60) NOT NULL,
    voucher_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, company_id)
      REFERENCES companies (tenant_id, id),
    UNIQUE (tenant_id, company_id, voucher_type, voucher_number)
);

CREATE INDEX idx_vouchers_company_date
    ON vouchers (tenant_id, company_id, voucher_date);
```

The final schema must also model financial-year-aware numbering, branch series if needed, voucher lines, journal entries, audit events, and all required constraints.
