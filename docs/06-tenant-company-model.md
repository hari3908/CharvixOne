# 06 – Tenant and Company Model

![Tenant and company hierarchy](../images/tenant-company-hierarchy.svg)

## Recommended hierarchy

- Platform: CHARVIX product operator.
- Tenant: one customer account / business group / accounting practice.
- Company: a legal entity whose books are maintained independently.
- Branch: an operating location within a company, if required.
- Financial year: a company's accounting period.
- Users: linked to a tenant and granted access to selected companies.

## Example

Tenant: ABC Group
Companies:
- ABC Traders Private Limited
- ABC Industries Private Limited
- ABC Services LLP

Each company has its own ledgers, vouchers, journal, financial year settings, tax configuration, and reports. A tenant user may be granted access to one, some, or all companies.

## Data isolation rules

1. Tenant context must come from authenticated server-side identity, not a client-supplied tenant ID alone.
2. Every company access must be checked against the user's membership/permission.
3. Every company-owned record must be scoped to the correct tenant and company.
4. Cross-tenant relationships must be rejected.
5. Tenant and company IDs must be included in relevant unique constraints and indexes.
6. Test direct API calls that attempt to substitute another tenant/company identifier.

## Database strategy

Start with one PostgreSQL database and shared tenant-aware tables. This is economical and simple to operate for an initial SaaS product. Keep the design capable of moving selected large customers to dedicated databases later.

Do not create one schema per company by default; it complicates migrations and reporting across companies. Revisit database-per-tenant only when isolation, regulatory, or customer scale requirements justify it.
