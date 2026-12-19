# 13 – API Conventions

## API style

Use versioned REST APIs with OpenAPI documentation.

Example base path:

```text
/api/v1
```

## Example resource paths

```text
/api/v1/auth
/api/v1/tenants
/api/v1/companies
/api/v1/companies/{companyId}/settings
/api/v1/companies/{companyId}/financial-years
/api/v1/companies/{companyId}/ledgers
/api/v1/companies/{companyId}/vouchers
/api/v1/companies/{companyId}/vouchers/{voucherId}/submit
/api/v1/companies/{companyId}/vouchers/{voucherId}/post
/api/v1/companies/{companyId}/vouchers/{voucherId}/reverse
/api/v1/companies/{companyId}/reports/trial-balance
```

## API rules

- Resolve tenant identity from authenticated context.
- Verify company membership on every company-scoped endpoint.
- Restrict company profile and reporting-currency changes to the company owner and record them in the audit trail.
- Do not allow reporting currency changes after a company has posted journal entries unless a currency-conversion workflow is provided.
- Never rely on hidden UI controls for authorization.
- Use pagination, sorting, and filter limits.
- Return consistent error structures with stable error codes.
- Validate input on the server.
- Use idempotency keys for posting and other retry-sensitive writes.
- Avoid exposing internal database entity structures directly.
- Use explicit DTOs/request-response models.
- Document permissions and state transitions in OpenAPI descriptions.

## Example posting request

```http
POST /api/v1/companies/101/vouchers/5001/post
Idempotency-Key: 7e2f...
```

The backend must re-check all permissions and accounting rules before posting. The client must not be able to force a voucher into `POSTED` by changing a request field.
