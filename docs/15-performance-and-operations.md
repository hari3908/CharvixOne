# 15 – Performance and Operations

## Initial performance approach

Start with PostgreSQL query plans, indexes, connection pooling, pagination, and measured application profiling. Do not add distributed infrastructure before measurements justify it.

## Recommended practices

| Concern | Approach |
|---|---|
| Database connections | HikariCP with measured pool sizing |
| Common CRUD | JPA where it remains clear and efficient |
| Financial reports | Reviewed SQL and suitable indexes |
| Large tables | Server-side pagination |
| Dashboard | Cache or precompute appropriate summaries |
| Exports | Background report jobs for large outputs |
| Attachments | Object storage, not database blobs by default |
| Cache | Caffeine initially; Redis only when shared/distributed cache is needed |
| Observability | Actuator, Micrometer, structured logs |
| Database growth | Monitor table/index size and query latency |

## Reporting performance

- Aggregate in PostgreSQL rather than loading every transaction into the browser.
- Make report filters explicit: company, financial year, date range, ledger, and status.
- Use keyset pagination for very large sequential transaction lists where appropriate.
- Consider summary tables/materialized views only after correctness and refresh strategy are defined.
- Reconcile summaries against journal lines.

## Operational essentials

- Health checks.
- Centralized logs with correlation IDs.
- Metrics for API latency, error rate, database pool usage, and slow queries.
- Backup schedule and retention.
- Restore drills.
- Database migration runbook.
- Upgrade and rollback procedure.
- Capacity monitoring.

## Avoid initially

Kafka, Kubernetes, Elasticsearch, microservices, and Redis Cluster are not required for the first release. Reconsider them only when a concrete requirement appears.
