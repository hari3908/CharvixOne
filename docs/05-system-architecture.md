# 05 – System Architecture

## Implemented architecture

The current connected application uses the browser client and Spring Boot service. PostgreSQL is the authoritative store; the Spring service's Flyway migrations manage the `charvix_one` schema.

```mermaid
flowchart LR
    U[User] --> W[React + TypeScript + Vite<br/>apps/web]
    W -->|REST /v1| S[Java 21 + Spring Boot<br/>apps/service]
    S -->|JPA / Hibernate + Flyway| P[(PostgreSQL<br/>database: postgres<br/>schema: charvix_one)]
    A[Express + TypeScript<br/>apps/api - standalone/alternate] -. separate API .-> P
```

The installed PWA caches only its public application shell and static build assets. Authenticated API responses and financial writes remain online-only; there is no offline ledger or synchronization queue. `apps/api` is a separate Express API package and is not started by the root workspace scripts or used by the current local workflow.

## Request flow

1. A user opens the React/Vite web app.
2. The client calls the Spring Boot API and authenticates using its session flow.
3. The backend resolves the authenticated user's permitted company context.
4. The request passes authorization and validation.
5. The relevant backend module executes its business use case.
6. The service reads/writes PostgreSQL within an appropriate transaction; Flyway applies schema migrations.
7. The API returns a bounded response suitable for the screen or report.

For local development, the Spring service reads `DATABASE_URL` from the project-root `.env` through `apps/service/run.ps1`. The local connection targets database `postgres` on port `5432`; the service uses its own `charvix_one` schema.

## Future architecture

If desktop packaging or offline transaction drafts are added, they must use the existing web UI and authoritative Spring/PostgreSQL backend. Any offline queue must have explicit identity, conflict, idempotency, and reconciliation rules; it must not create a competing accounting database.

## Architectural layers

### Presentation
The current React UI handles display, navigation, input validation for usability, and API calls. It is installable as a PWA, but its service worker does not cache private financial data. The UI is not authoritative for accounting validation.

### API and application
Spring Boot controllers expose versioned APIs. Application services coordinate use cases and module boundaries. The separate Express API should not be assumed to share the Spring service's deployment or migration lifecycle.

### Domain modules
Finance rules, posting, approvals, period locks, and reporting definitions belong in backend domain/application modules.

### Infrastructure
PostgreSQL, object storage, optional cache, background workers, logs, metrics, and deployment configuration.

## Core rule

All financial writes must pass through the authoritative backend posting rules, regardless of client or deployment mode.
