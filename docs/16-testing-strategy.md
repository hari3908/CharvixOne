# 16 – Testing Strategy

## Test layers

| Layer | Tools | Examples |
|---|---|---|
| Unit | JUnit 5 | Debit/credit rules, voucher state machine |
| Integration | Testcontainers + PostgreSQL | Constraints, transactions, tenant isolation |
| API | Spring test support / REST client | Authorization, validation, idempotency |
| UI | Playwright | Company switching, voucher entry, reports |
| Performance | k6 or equivalent | Concurrent users, report latency |
| Security | Dependency scanning and targeted security tests | Authentication and access boundaries |

## Mandatory accounting tests

1. An unbalanced voucher cannot be posted.
2. A posted voucher cannot be silently edited or deleted.
3. A reversal produces the correct opposite accounting effect.
4. A duplicate post request does not create duplicate journal entries.
5. A closed financial period rejects posting.
6. A user without company access cannot read or write that company's data.
7. A tenant cannot access another tenant's data by changing an ID.
8. Concurrent posting does not duplicate a voucher.
9. Trial Balance agrees with the journal aggregation.
10. Cached report values reconcile to authoritative data.
11. Rounding behavior is deterministic.
12. Financial-year boundaries and date/timezone behavior are correct.
13. Personal-finance records are isolated by user and never enter company journals.
14. The PWA serves its shell offline without caching authenticated API responses.

## Test data

Create repeatable sample tenants, companies, ledgers, vouchers, and expected reports. Keep test fixtures separate from production data. Never use customer financial records in ordinary development environments without approved controls and anonymization.
