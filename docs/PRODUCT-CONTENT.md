# Product descriptions

The landing page's module cards are interactive. Selecting any of the 30 module labels opens an original, keyboard-accessible detail dialog describing its purpose, typical workflow, and intended outcome.

The descriptions are maintained as typed data in `apps/web/src/data/modules.ts` alongside the five product groups. Keep them distinct and specific when extending the roadmap; avoid importing vendor product copy, screenshots, logos, or marketing claims.

## Groups

- **Finance:** Accounting, Invoicing, Expenses, Sign, Spreadsheet, ESG.
- **Human Resources:** Employees, Payroll, Recruitment, Time Off, Appraisals, Fleet.
- **Sales:** CRM, Sales, Subscriptions, POS Shop, POS Restaurant, Rental.
- **Marketing:** Social Marketing, Email Marketing, SMS Marketing, Marketing Automation, WhatsApp, Surveys.
- **Supply Chain:** Inventory, Manufacturing, Maintenance, PLM, Quality, Purchase.

Module details are concept descriptions, not claims that those workflows have already been implemented. Build and validate each module in its planned delivery phase before presenting it as an available feature.
