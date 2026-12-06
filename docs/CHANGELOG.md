# Development changelog

## 2026-12-05

- Fixed the onboarding layout appearing unstyled after account creation by moving its shared CSS out of a phone-only media query; retained tablet and phone layout overrides.
- Moved the mobile quick-navigation bar outside the sticky, blurred header so its fixed positioning is anchored to the viewport at phone widths; retained six evenly sized navigation items and safe-area spacing.
- Added the documented multi-app onboarding journey with original app-selection details, account/company setup, development-only email verification codes, workspace activation, optional teammate invitations, and a personalized app dashboard.
- Added PostgreSQL migration `002_onboarding.sql`, authenticated onboarding APIs, per-user selection/profile persistence, expiring and attempt-limited HMAC-protected verification codes, saved teammate invitations, and append-only onboarding activity events.
- Added `docs/ONBOARDING-FLOW.md` documenting the workflow, persistence, API routes, and the current email-provider limitations.
- Fixed existing API type errors in contact/lead validation and Express route parameter handling so the API compiles with strict TypeScript.
- Added a responsive announcement ribbon and a compact mobile quick-navigation bar styled for the provided layout reference.
- Added the Accounting workspace with an overview, starter and custom chart of accounts, searchable journal, balanced two-account posting, account-filtered ledger, reports, and CSV export; see `docs/ACCOUNTING-FLOW.md` for assumptions and current limits.
- Added PostgreSQL migration `003_accounting.sql`, authenticated user-scoped Accounting APIs, transactional posting and audit events, and migration `004_accounting_user_cleanup.sql` for cascading deletion of user-owned Accounting data.
- Reworked the small-screen header into a brand row with an account action; added safe-area spacing so the bottom navigation does not cover page content.
- Added accessible sign-in and account-creation dialogs connected to the existing API session endpoints.
- Improved API and sign-in errors to clearly identify Supabase credential, database, and connection failures without exposing secrets.
- Clarified IPv6/direct-host connection timeouts and recommended the Supabase Session pooler for IPv4-only networks.
- Added a development demo-user seed command. It stores a scrypt password hash in PostgreSQL and never replaces an existing account's password.
- Removed remote font loading so the landing page uses system fonts and makes no font-provider requests.
- Replaced placeholder mail links and footer links with working account actions and in-page navigation.
- Added module-specific details interactions for all 30 roadmap entries; see `docs/PRODUCT-CONTENT.md`.
- Added project originality and responsive-design notes in `docs/ORIGINALITY.md` and `docs/RESPONSIVE-DESIGN.md`.

## 2026-12-04

- Established the separate React/TypeScript web workspace and original Charvix One landing page.
- Added the initial business-module roadmap in `PRODUCT-ROADMAP.md`.
- Replaced native Rollup with its WebAssembly package to avoid Windows Application Control blocking the native binary.
