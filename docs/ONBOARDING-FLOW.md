# Legacy workspace onboarding

**Status:** Retired from the active application. This document describes the former Node/Express onboarding prototype. The current Spring Boot application provides email/password authentication, company setup, and company membership; do not use the legacy onboarding endpoints described below. Existing tables are retained and are not automatically migrated or deleted.

The onboarding experience is an original Charvix One workflow informed by the steps in `app documentaion.docx`. The document is used as a process reference only; its logos, screenshots, illustrations, and wording are not used in the product.

## Flow

1. Select one or more apps from Finance, Human Resources, Sales, Marketing, and Supply Chain. App details open in an accessible panel, and the selection summary stays visible beside the app catalog.
2. Enter an email and password for a new account, then add a name, company, and optional phone number. Signed-in users can add or update the profile without registering again.
3. Verify the account email before activation. In local development, the API returns a one-time six-digit code to the interface; codes expire after 15 minutes and allow at most five attempts.
4. Activate the workspace, then save up to ten teammate names and email addresses or skip the invitation step.
5. Open the workspace dashboard. A single selected app opens directly; multiple selected apps appear as app tiles. App launch and setup actions are recorded in the onboarding activity log.

## Email and invitations

The project does not have an email delivery provider configured. Development verification codes are explicitly labeled as local-only. In `NODE_ENV=production`, the verification-code endpoint returns an error instead of claiming an email was sent or bypassing verification. Configure a real email provider before enabling production verification. Set `ONBOARDING_CODE_SECRET` to a shared random secret of at least 32 bytes when running multiple API instances; without it, the development-only secret is generated per process and pending codes expire if the API restarts.

Teammate invitations are saved in the database with a pending status represented by their presence in the invitations table. They are **not emailed** by this implementation; the UI and API response state that clearly.

## Persistence and API

Migration `apps/api/migrations/002_onboarding.sql` creates:

- `user_onboarding`: company profile, selected apps, verification state, and workspace activation state.
- `onboarding_events`: append-only user-specific records for saved profiles, verification, activation, skipped or saved invitations, and app launches.
- `onboarding_invitations`: teammate details entered during setup.

The former API used `DATABASE_URL` with PostgreSQL. Local development for the active service uses the installed PostgreSQL server; hosted PostgreSQL providers are configurable and are not tied to this retired onboarding model.

Authenticated routes:

- `GET /v1/onboarding` and `PUT /v1/onboarding`
- `POST /v1/onboarding/verification/send` and `/confirm`
- `POST /v1/onboarding/activate`
- `POST /v1/onboarding/invitations` and `/skip`
- `GET /v1/onboarding/events`
- `POST /v1/onboarding/activity`

All records are scoped to the signed-in user. Profile, verification, activation, invitation, and app-launch changes are logged in `onboarding_events`.
