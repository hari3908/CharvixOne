# 19 – Future ERP Expansion

## Module roadmap

| Module | Example capabilities | Finance integration |
|---|---|---|
| Inventory (MVP delivered) | Items, stock, warehouses, moving weighted-average valuation | Purchase receipts and sales issues post inventory and cost of goods journals |
| CRM | Leads, opportunities, customer activity | Customer master and sales handoff |
| Procurement | Requisitions, purchase orders, vendors | Purchase invoice and payable posting |
| HRMS | Employee records, leave, attendance | Employee-related accounting |
| Payroll | Salary processing, deductions | Payroll journal posting |
| Manufacturing | BOM, production, work orders | WIP, inventory, and production accounting |
| Projects | Project budgets, costs, billing | Cost centres and project accounting |

## Integration rule

Future modules must call controlled Finance application interfaces to create accounting effects. They must not write directly to journal tables.

## Example: sales invoice

1. Sales module validates customer, items, pricing, and tax.
2. Sales invoice is approved/posted.
3. Sales module requests an accounting posting through the Finance interface.
4. Finance validates ledgers, period, tax treatment, and balanced entries.
5. Finance posts the journal atomically.
6. Sales stores the resulting accounting reference.

## Extensibility

Keep stable domain interfaces and versioned APIs. Introduce event-driven integration only when asynchronous workflows or independent services justify it. A transactional outbox can be used to reliably publish events after database commits.
