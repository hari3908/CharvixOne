# 07 – Deployment Modes

The current deployment target is the Spring Boot service in `apps/service` with the React/Vite client in `apps/web`. The responsive client is installable as a PWA; its shell and static assets are cached, while API operations require a live service.

```mermaid
flowchart LR
    PWA[React + Vite installable web app] -->|HTTPS /v1, online only| Service[Spring Boot service]
    Service --> Database[(PostgreSQL)]
    Desktop[Tauri desktop - planned] -. future client .-> Service
    Offline[Offline drafts and sync - not implemented] -. future capability .-> Desktop
```

## Local development

- Run the Spring Boot service against the developer's local PostgreSQL server at `localhost:5432`.
- The current local setup uses database `postgres` and Flyway-managed schema `charvix_one`.
- `apps/service/run.ps1` reads `DATABASE_URL` from the project-root `.env` and maps it to the Spring datasource configuration. Keep the password in the ignored `.env`, not in source control.
- The root development scripts run `apps/service` and `apps/web`. `apps/api` is a separate Express package and is not part of this active local workflow.

## Mode A – Cloud SaaS (build first)

- CHARVIX operates the backend and PostgreSQL (managed or self-hosted).
- The web client/PWA connects over HTTPS and uses the same backend.
- Tenant data is isolated by backend authorization and database controls.
- Centralized updates, monitoring, backup, and recovery.

## Mode B – Customer-hosted / on-premise (build second)

- Customer operates the backend and PostgreSQL on a server or virtual machine.
- Users connect through the customer's LAN or approved secure network.
- Same application image, schema migrations, and APIs as cloud.
- Customer owns infrastructure operations unless a managed service agreement says otherwise.

## Mode C – Desktop offline (build later)

- Desktop may retain selected local reference data and a local transaction outbox.
- Offline-created transactions receive unique client-generated operation IDs.
- Sync submits operations to the server with idempotency protection.
- Server validates permissions, period status, ledger state, numbering, and accounting balance before posting.
- Conflicts must be shown for user resolution; never silently overwrite posted accounting records.

## Offline design guardrails

The current PWA is not an offline accounting application. The service worker excludes `/v1/` traffic and caches no authenticated API response. If offline drafts are implemented later, do not allow unrestricted offline posting into the authoritative books; keep drafts local until server acceptance and resolve conflicts explicitly.

## Deployment portability

Keep environment configuration external to the application image. Use the same versioned backend artifact for cloud and on-premise deployments. Document supported PostgreSQL versions, backup/restore steps, upgrade sequence, and rollback strategy.
