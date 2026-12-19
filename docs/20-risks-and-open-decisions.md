# 20 – Risks and Open Decisions

## Key risks

| Risk | Mitigation |
|---|---|
| Cross-tenant data exposure | Server-side authorization, database constraints/RLS, adversarial tests |
| Incorrect accounting entries | Domain review, invariant checks, immutable journal, reconciliation |
| Offline sync duplicates/conflicts | Idempotency, local outbox, server validation, explicit conflict UI |
| Tax rules become outdated | Versioned configuration and qualified compliance review |
| Poor report performance | SQL plans, indexes, pagination, measured summaries |
| Data loss | Automated backups, offsite copies, restore drills |
| Scope expansion | Phase gates and explicit release scope |
| Premature microservices | Modular monolith until evidence supports extraction |

## Decisions to make before production

1. Exact Indian accounting and statutory scope for the first release.
2. Whether the first release supports multi-currency.
3. Whether maker-checker approval is mandatory or configurable.
4. Voucher numbering policy by company, year, type, branch, and series.
5. Supported financial-year patterns and period closing rules.
6. Data retention, customer export, and account termination policy.
7. Cloud region, backup objectives, and recovery objectives.
8. On-premise supported operating systems and upgrade responsibility.
9. Whether offline mode is required for the first customer cohort.
10. Subscription and licensing model.

## Recommendation

Keep the first production scope narrow: tenant/company management, masters, core vouchers, journal posting, and essential financial reports. Expand tax automation, offline synchronization, and additional ERP modules only after the core books are reliable.
