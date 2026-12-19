# 03 – Product Scope and Actors

## Initial product scope

The first product release is a Finance & Accounting application inspired by the workflow and usability of desktop accounting software. It is not intended to copy another product's proprietary interface or implementation.

### Initial capabilities

- Tenant registration and administration
- Multiple companies under one tenant
- Company profile and financial-year setup
- Users, roles, and company-level permissions
- Account groups and ledgers
- Opening balances
- Payment, receipt, contra, and journal vouchers
- Sales and purchase accounting
- Customer and supplier balances
- Banking and reconciliation
- GST/tax configuration and reports
- Day Book, Cash Book, Bank Book, Ledger, Trial Balance, Profit & Loss, Balance Sheet
- Audit trail, export, print, and backup operations

The current React/Spring MVP has delivered the company/accounting foundation, sales/receivables, supplier purchases/payables, manual bank-statement reconciliation, and configurable tax codes for tax-exclusive sales and purchase documents. Statutory tax filing, e-invoicing, and other jurisdictional submissions are not included. Other listed workflows remain roadmap scope until implemented.

## Actors

| Actor | Responsibilities |
|---|---|
| Platform administrator | Operates the product, manages tenants, plans, platform settings, and support access |
| Tenant owner | Owns the customer account, manages subscription and tenant users |
| Tenant administrator | Manages users and company access within the tenant |
| Company administrator | Maintains company settings, financial periods, and company permissions |
| Accountant | Creates, reviews, posts, and reports accounting transactions according to permissions |
| Data-entry operator | Enters drafts and supporting documents |
| Approver | Reviews and approves transactions where maker-checker is enabled |
| Auditor / read-only user | Reviews records and reports without changing books |

## Important separation

Platform support staff should not automatically receive access to customer financial records. Any exceptional support access must be permissioned, time-limited, logged, and visible to the customer where appropriate.
