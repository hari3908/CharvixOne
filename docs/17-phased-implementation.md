# 17 – Phased Implementation Plan

Build incrementally. Each phase should end with a demonstrable, tested deliverable. The current architecture and delivery status are maintained in [`PRODUCT-ROADMAP.md`](../PRODUCT-ROADMAP.md).

| Phase | Scope | Exit deliverable |
|---|---|---|
| 1 | UI foundation with static data | Navigable frontend prototype |
| 2 | Backend and database foundation | Working API + local PostgreSQL |
| 3 | Identity and tenant management | Secure independent customer accounts |
| 4 | Company and financial-year management | Multiple companies per tenant |
| 5 | Accounting masters | Groups, ledgers, opening balances |
| 6 | Accounting engine | Validated double-entry posting |
| 7 | Vouchers | Payment, receipt, contra, journal |
| 8 | Sales and purchasing | Sales MVP, supplier purchase orders linked to bills, payments, returns, receivables/payables, and configurable tax posting |
| 9 | Banking and taxation | Manual/CSV statement imports, exact-amount reconciliation, company-scoped tax codes, and tax registers |
| 10 | Financial reports | Core statements plus date-filtered sales/purchase tax registers; filing and statutory submissions remain out of scope |
| 11 | Progressive web application | Installable responsive web app with a cached public shell and static assets; financial API data and writes remain online-only until a reviewed sync/conflict design exists |
| 12 | Production readiness | Security review, performance, backup/restore drills, monitoring, deployment, incident response, and customer data export |

## Suggested release gates

### Alpha
- One test tenant.
- One or more test companies.
- Masters and basic vouchers.
- Internal-only sample data.
- Personal finance MVP isolated from company books.

### Private beta
- Tenant isolation verified.
- Core reports reconciled.
- PWA navigation shell and static assets work offline; private financial records are never cached by the service worker.
- Backup/restore tested.
- Limited invited customers with support process.

### Production
- Security review completed.
- Tax/accounting workflows reviewed by domain specialists.
- Monitoring and incident response active.
- Data export and customer exit process documented.
- Service availability and backup objectives defined.

## Development rule

Do not start a later phase merely because screens exist. Complete the prior phase's acceptance criteria and tests first.
