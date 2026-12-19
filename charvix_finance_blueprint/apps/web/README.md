# CHARVIX Finance web prototype

This React + TypeScript application implements the Phase 1 static-data UI prototype described in [`../../docs/18-phase-1-ui-backlog.md`](../../docs/18-phase-1-ui-backlog.md). Sign-in, workspace registration, invitation acceptance, and company creation are preview-only flows; they do not authenticate users or persist records. Figures and records are illustrative; there is no API, database connection, or accounting posting.

## Run locally

```powershell
npm install
npm run dev
```

## Build and lint

```powershell
npm run build
npm run lint
```

There is not yet a test runner or single-test command. The UI can be searched with `Ctrl+K` / `⌘K`; voucher drafts and demo companies created in the prototype remain in memory only.
