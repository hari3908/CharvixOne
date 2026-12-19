# 02 – Architecture Refinements and Important Corrections

This file tightens several areas that need explicit decisions before implementation.

## 1. Separate three concepts

Do not treat these as interchangeable:

- **Multi-tenant:** multiple customer organizations use the platform, with strict data isolation.
- **Multi-company:** one tenant can manage multiple legal entities.
- **Offline:** a desktop device can create or view permitted data without contacting the server.

A local/on-premise server is not the same as offline desktop operation.

## 2. Start connected-first

Recommended order:

1. Cloud SaaS with web client.
2. Cloud SaaS with Tauri desktop client.
3. Customer-hosted/on-premise deployment using the same backend and database.
4. Limited offline desktop capability with explicit synchronization rules.

This reduces early complexity and avoids introducing synchronization conflicts into the first accounting release.

## 3. Do not use SQLite as a second authoritative accounting database

PostgreSQL should remain the authoritative ledger database in cloud and on-premise deployments. If SQLite is added for offline mode, treat it as a local queue/cache with a controlled sync protocol. It must not silently become a competing source of truth.

## 4. Use a modular monolith, not premature microservices

Keep modules independently structured with clear interfaces, but deploy one backend initially. Extract services only when scale, team ownership, availability requirements, or independent deployment needs justify the operational cost.

## 5. Make the journal the source of truth

Posted journal lines should be the authoritative accounting record. Voucher screens are business documents that produce journal entries when posted. Reports should derive from posted journal entries, not from draft voucher data or UI calculations.

## 6. Strengthen tenant/company integrity

Every tenant-owned business record should carry a tenant scope. Company-owned records should also carry a company scope. Enforce consistency using:
- Backend authorization on every request.
- Composite foreign keys or equivalent database constraints.
- Tenant-aware unique constraints.
- PostgreSQL row-level security where appropriate, with careful connection/session handling.
- Negative tests proving cross-tenant access is rejected.

A `tenant_id` column alone does not guarantee isolation.

## 7. Avoid assuming all voucher numbers are globally unique

Numbering should be configurable by company, financial year, voucher type, and optionally series/branch. Define the exact numbering policy before creating constraints.

## 8. Distinguish accounting dates from system timestamps

Store business dates as `DATE` where appropriate. Store event/system timestamps as timezone-aware timestamps. Define the company's timezone and avoid deriving accounting dates from the server's timezone.

## 9. Plan for multi-currency deliberately

Store transaction currency, base/reporting currency, exchange rate, and base-currency amounts where required. Define rounding rules and realized/unrealized exchange difference treatment with accounting-domain review. Do not add multi-currency complexity to Phase 1 UI unless it is part of the first release scope.

## 10. Treat compliance as a maintained product capability

GST, e-invoicing, e-way bills, statutory formats, and tax rates can change. Keep tax rules configurable and versioned. Validate current Indian requirements with qualified domain experts before release; do not hard-code assumptions into the accounting engine.
