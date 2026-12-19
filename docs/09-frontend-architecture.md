# 09 – Frontend Architecture

## Shared frontend approach

The delivered client is React + TypeScript + Vite with Material UI. It is responsive and installable as a PWA. The service worker caches the public application shell and hashed static assets only; authenticated financial API data and writes are never cached and require connectivity. Native shells and offline drafts are future capabilities, not current behavior.

## Suggested libraries

- Vite: development and build tooling.
- React Router: route management.
- TanStack Query: server state and request caching.
- Zustand: small client-side UI state.
- React Hook Form + Zod: forms and client-side usability validation.
- TanStack Table: ledger and voucher tables.
- Tailwind CSS + accessible component library: UI styling and controls.
- Recharts: dashboard visualizations where charts add value.

## Suggested project structure

```text
apps/
  web/
  desktop/
    src-tauri/
packages/
  ui/
  api-client/
  shared/
  validation/
  accounting-display/
```

A feature-first UI structure is recommended:

```text
features/
  dashboard/
  tenant/
  companies/
  masters/
  vouchers/
  sales/
  purchase/
  banking/
  taxation/
  reports/
  settings/
```

## UX requirements for accounting software

- Keyboard-friendly data entry.
- Fast voucher navigation and search.
- Clear debit/credit columns.
- Strong distinction between draft, pending approval, posted, reversed, and rejected states.
- Company and financial-year context always visible.
- Filterable, paginated tables.
- Clear validation messages beside the relevant field.
- Confirmations for irreversible or high-impact actions.
- Accessible contrast and scalable layouts.

## Frontend must not be trusted for

- Tenant authorization.
- Company authorization.
- Voucher balancing.
- Tax correctness.
- Period-lock enforcement.
- Posting or reversal decisions.

The backend must repeat and enforce all security and financial validations.
