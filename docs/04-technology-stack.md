# 04 – Technology Stack

## Stack and implementation status

| Layer | Current implementation | Planned direction / notes |
|---|---|---|
| Web UI | React + TypeScript + Vite (`apps/web`) | Browser client; keep UI independent of backend implementation |
| Styling and components | Material UI and project CSS | Maintain the existing component system; avoid assuming Tailwind or shadcn/ui |
| Desktop | Not currently implemented | Tauri may package the shared UI in a later phase |
| Active backend | Java 21 + Spring Boot (`apps/service`) | Modular monolith used by root development scripts and Render |
| Additional API | Express + TypeScript + `pg` (`apps/api`) | Separate standalone/alternate API; not in root workspaces or current Render configuration |
| API contract | Versioned REST endpoints under `/v1` | Keep response shapes stable; add OpenAPI where adopted |
| Primary database | PostgreSQL | Local development may use PostgreSQL on `localhost:5432`; hosted deployments provide their own connection |
| Persistence | Spring Data JPA / Hibernate in the Spring service; direct `pg` queries in `apps/api` | Keep persistence approaches explicit until the second API is consolidated or retired |
| Migrations | Flyway in `apps/service`; SQL migration scripts in `apps/api` | Keep schemas and migration ownership clear per backend |
| Security | Spring Security in the Spring service | Security configuration remains server-side and environment-specific |
| Tests | JUnit and Spring test dependencies in `apps/service`; TypeScript checks in `apps/api` | Add PostgreSQL integration coverage as needed; current service tests may use H2 |
| Build | Maven Wrapper + npm workspaces | Root scripts build the web client and Spring service |
| Containers | Docker for the Spring service deployment | Local PostgreSQL can run directly on the developer machine |
| Observability | Spring Actuator/Micrometer not currently wired in the active service | Add health/metrics instrumentation as operational needs are established |

`apps/api` has its own package and scripts but is not included in the root workspace. Do not treat it as the active API without first updating workspace, deployment, and documentation ownership consistently.

## Free-first development resources

- PostgreSQL: use a local installation for development or a managed/self-hosted server for deployment.
- Java/OpenJDK: free distribution.
- Spring Boot: open source.
- React, TypeScript, Vite: open source.
- Tauri: open source.
- Flyway Community: review edition/licensing needs for the selected features.
- DBeaver Community: database administration.
- Git: version control.
- GitHub Free or another Git hosting free tier: source control.
- JUnit and Playwright: automated testing.

Free cloud tiers are useful for prototypes, not as the only production backup or availability plan. Check current provider limits before choosing a hosted free tier.

## Version policy

Use supported LTS/runtime versions and pin versions in build files. Do not automatically upgrade production dependencies without tests. Review security advisories and license terms before release.
