# 18 – Phase 1 UI Backlog (Static First)

## Goal

Create a polished, navigable CHARVIX Finance prototype using static/sample data only. Do not connect a real accounting database or implement real posting in this phase.

## Prototype implementation

The React + TypeScript web prototype is in `apps/web`. It includes the responsive workspace shell, dashboard, voucher entry and list, accounting masters, sales and purchase workflows, bank and cash views, sample report previews, company/member screens, and settings. The sign-in, password-reset, workspace-registration, invitation, and workspace-selection screens are preview-only flows; they do not authenticate users or create accounts. New and edited records are held in memory only. It does not connect to PostgreSQL or persist entries; sample records and figures are presentation-only. All Phase 1 UI items below are implemented as static/demo screens, not production accounting behavior.

## Small task breakdown

### 1. Brand and shell
- [x] Define logo placeholder, color tokens, typography, spacing.
- [x] Create application shell.
- [x] Create collapsible sidebar.
- [x] Create top bar with profile and notifications.
- [x] Add company and financial-year context selector.
- [x] Add responsive behavior.

### 2. Authentication screens
- [x] Login screen.
- [x] Forgot-password screen.
- [x] Tenant registration screen mockup.
- [x] Invitation acceptance screen mockup.

### 3. Tenant and company selection
- [x] Tenant/workspace selection.
- [x] Company cards.
- [x] Company creation form mockup.
- [x] Company profile view.
- [x] Financial-year selection.

### 4. Dashboard
- [x] Cash and bank cards.
- [x] Receivables and payables cards.
- [x] Income and expense cards.
- [x] Recent voucher table.
- [x] Chart placeholders with clearly labelled sample data.
- [x] Recent activity panel.

### 5. Masters
- [x] Account group list.
- [x] Ledger list.
- [x] Ledger create/edit mockup.
- [x] Cost centre list.
- [x] Opening balance mockup.

### 6. Vouchers
- [x] Voucher list.
- [x] Payment entry screen.
- [x] Receipt entry screen.
- [x] Contra entry screen.
- [x] Journal entry screen.
- [x] Draft and sample status presentation (no live posting).
- [x] Static validation examples.

### 7. Sales and purchase
- [x] Customer list.
- [x] Supplier list.
- [x] Sales invoice mockup.
- [x] Purchase invoice mockup.
- [x] Credit/debit note mockups.

### 8. Reports
- [x] Day Book.
- [x] Ledger statement.
- [x] Trial Balance.
- [x] Profit & Loss.
- [x] Balance Sheet.
- [x] Report filter panel and print preview.

### 9. Settings and access
- [x] User list.
- [x] Role/permission screen mockup.
- [x] Company settings.
- [x] Financial-year settings.

## Phase 1 acceptance criteria

- Every navigation item opens a working screen; demo-only actions are clearly identified.
- All forms have consistent labels, required-field indicators, and sample validation states.
- Tables support static sorting/filter UI where practical.
- Sample data is visibly identified as demo data.
- Web layout works at common desktop and tablet widths.
- Keyboard navigation and accessible labels are considered.
- No screen claims that a financial transaction has actually been posted.
