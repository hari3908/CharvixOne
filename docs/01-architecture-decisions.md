# 01 – Architecture Decisions

## Approved baseline

| Decision | Selection |
|---|---|
| Product | Tally-like Finance & Accounting, future ERP |
| Client platforms | Web now; Windows desktop with Tauri is planned |
| Web UI | React + TypeScript |
| Desktop shell | Tauri using shared React UI (planned; not in the current workspace) |
| Backend | Java + Spring Boot |
| Architecture style | Modular monolith |
| Primary database | PostgreSQL; local development can use the installed PostgreSQL server |
| Local desktop storage | Not required for connected-first release; SQLite may be introduced for offline mode |
| Business model | SaaS multi-tenant |
| Company model | Multiple companies per tenant |
| Deployment | Cloud SaaS and customer-hosted/on-premise |
| Initial development | UI first, then integrate in small increments |

## Current repository implementation

- `apps/web` is the React + TypeScript + Vite browser client.
- `apps/service` is the Java 21 + Spring Boot modular-monolith API used by the root workspace scripts and the current Render deployment.
- The Spring service connects to PostgreSQL and runs Flyway migrations in the `charvix_one` schema.
- `apps/api` is a separate Express + TypeScript API using PostgreSQL. It is not part of the root npm workspaces or current Render service configuration; treat it as a standalone/alternate implementation until it is explicitly consolidated.
- Tauri packaging and desktop offline support are future work, not capabilities of the current application.

## Recommended customer hierarchy

**Platform → Tenant (customer account) → Companies → Branches / financial years → Finance records**

A tenant may represent a business group, accounting practice, or customer organization. A tenant may own or administer several legal entities (companies). Each company maintains its own books, financial years, vouchers, ledgers, and reports.

## Why multi-tenant + multi-company

This supports independent customers while allowing each customer to manage more than one company from one account. It is more flexible than a single-company installation and provides a clear commercial path for SaaS subscriptions.

## Architecture principle

Use one accounting engine for every client and deployment mode. Web and desktop clients must not implement separate debit/credit, posting, tax, or balance logic. The backend owns authoritative accounting rules.

## Decision status

These are the recommended project defaults, subject to the implementation status above. Any later change should be recorded with the reason, impact, migration plan, and date in an Architecture Decision Record (ADR).
