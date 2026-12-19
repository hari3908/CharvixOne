# 08 – Backend Modules and Boundaries

## Initial module map

| Module | Owns |
|---|---|
| identity | Authentication identity and user profile |
| tenant | Tenant lifecycle and tenant settings |
| company | Company, branch, financial-year settings |
| access | Roles, permissions, user-company grants |
| masters | Account groups, ledgers, cost centres, currencies |
| accounting | Journal model, posting rules, balances |
| voucher | Voucher documents, numbering, draft/approval lifecycle |
| sales | Sales invoices and credit notes |
| purchase | Purchase invoices and debit notes |
| banking | Bank accounts and reconciliation |
| taxation | Tax configuration and tax calculations |
| reporting | Financial reports and report exports |
| audit | Security and business audit events |
| documents | Attachments and document metadata |
| notification | In-app notifications and alerts |

## Implemented Spring service modules

The current executable service is a modular monolith under `apps/service/src/main/java/com/charvix/service`: authentication, companies, accounting, sales, purchases, banking, taxes, inventory, monthly budget planning, fixed assets, project/cost-centre accounting, payroll, and personal finance are implemented with authenticated APIs and Flyway migrations V1–V23. Company finance data is scoped by company membership. The personal-finance module is separately scoped to the signed-in user and includes accounts, income/expense transactions, monthly budgets, savings goals, currency preferences, net-worth summaries, credit cards, explicitly recorded recurring transactions and reminders, reducing-balance loans with manually recorded EMI payments, and transaction CSV import/export; personal entries never post into company books. Loan proceeds and repayments update the selected personal asset account and linked loan liability; the EMI schedule is informational and does not post automatically. Inventory covers item and warehouse masters, moving weighted-average stock, purchase-bill/sales-invoice posting, warehouse transfers, stock counts/adjustments, and customer/supplier return restocking. Budget reports compare account/month targets with posted actuals. Fixed assets post acquisitions, repeat-safe monthly straight-line depreciation, and disposal journals that remove cost and accumulated depreciation and recognize proceeds and gain/loss. Project accounting attaches optional project and cost-centre allocations to journal lines and reports allocated activity. Payroll supports employee records, user-entered gross pay and deductions, payroll journals, and net-pay posting; statutory calculations and filing are deliberately excluded. Account-level import/export, tenant administration, vouchers/approvals, multi-currency accounting, and statutory tax submissions remain future work.

## Module boundary rules

- A module owns its tables and repository access.
- Other modules call its public application interface rather than querying its tables directly.
- Avoid circular dependencies.
- Shared code should be limited to genuinely cross-cutting concerns.
- Keep accounting posting as a controlled use case, not a generic repository save.
- Use internal domain events for decoupled actions within the monolith where useful.

## Suggested package layout

```text
com.charvix
  common
  identity
  tenant
  company
  access
  masters
  accounting
  voucher
  sales
  purchase
  banking
  taxation
  reporting
  audit
  documents
  notification
```

Within each module, separate API/controller, application/use-case, domain, and infrastructure/persistence code as appropriate. Do not over-engineer every simple CRUD feature, but keep accounting rules isolated and testable.
