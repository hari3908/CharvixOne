# 14 – Security and Audit

## Identity and access

- Use Spring Security.
- Use a secure password hashing algorithm such as Argon2id or BCrypt with an appropriate work factor.
- Consider OIDC/OAuth 2.0 for enterprise identity integration when needed.
- Apply least privilege.
- Support role and company-level permissions.
- Revoke sessions/tokens when users are disabled or access is withdrawn.

## Tenant isolation

- Tenant scope comes from authenticated identity.
- Verify company access on every request.
- Enforce tenant/company consistency in the database.
- Consider PostgreSQL row-level security as defense in depth.
- Never allow support or platform administrators unrestricted financial access by default.

## Audit events

Capture at least:
- Login and security events.
- User/role/permission changes.
- Company and financial-year setting changes.
- Voucher creation, edit, approval, posting, cancellation, and reversal.
- Ledger/master changes.
- Report exports where sensitive.
- Administrative support access.

Audit records should include actor, tenant, company where relevant, action, entity reference, timestamp, correlation/request ID, and appropriate before/after change information. Avoid logging passwords, tokens, or unnecessary sensitive data.

## Data protection

- TLS for network traffic.
- Encryption at rest through infrastructure/database/storage controls.
- Secrets in a secrets manager or protected environment configuration.
- Regular patching and dependency scanning.
- Automated backups and tested restores.
- Documented incident response and access review process.

## Production gate

Do not onboard real customer financial data until tenant isolation, authorization, backup restoration, and security tests have passed independent review.
