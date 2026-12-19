# Cloudflare Pages and Render deployment

The React application is hosted on Cloudflare Pages. The Java 21/Spring Boot API runs as a Render web service because Cloudflare Pages cannot run a Java server. A Pages Function proxies `/v1/*` requests to the API on the same origin, preserving the HttpOnly session cookie.

## 1. Deploy the API to Render

1. In Render, create a Blueprint from the CharvixOne Git repository and approve `render.yaml`.
2. Select the free web service plan. The API service builds from `apps/service/Dockerfile`.
3. Set the prompted `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD` values in Render's secret environment settings. Use the existing PostgreSQL connection and database; convert its URL to JDBC form (`jdbc:postgresql://<host>:5432/<database>?sslmode=require`) and do not commit credentials.
4. Confirm Render's `/health` check passes and note the service's HTTPS origin, for example `https://charvixone-api.onrender.com`.

The application runs Flyway migrations at startup. Existing installations at V6 remain unchanged; new installations apply the additive migrations. Keep Hibernate schema validation enabled. Render's free service sleeps after inactivity and can take around a minute to wake; it is intended for evaluation, not production.

## 2. Deploy the UI to Cloudflare Pages

1. Create a Cloudflare Pages project named `charvixone` with `main` as its production branch. For GitHub Actions deployments, do not also enable a competing Git-based build in Cloudflare.
2. In the GitHub repository settings, add the Actions secrets `CLOUDFLARE_API_TOKEN` (scoped to the Cloudflare account with Pages edit permission) and `CLOUDFLARE_ACCOUNT_ID`. Do not commit credentials.
3. The `Deploy Cloudflare Pages` workflow builds with Node.js 22 and deploys `apps/web/dist` on pushes to `main`; it can also be started manually from the Actions tab.
4. Add the `API_ORIGIN` environment variable to the Pages project's Production Functions settings, with the Render HTTPS origin from step 1 (no trailing path or credentials).
5. Verify `/`, `/v1/auth/session` (expected `401` when signed out), and `/health` on the Render API origin.

The `/v1/*` Pages Function forwards requests and cookies to the API. It requires `API_ORIGIN` to be an HTTPS origin. Authentication cookies remain secure, HttpOnly, SameSite=Lax, and scoped to `/v1`.

## Free-plan limitations

Cloudflare Pages static assets are free within the platform's limits. Render's free web service spins down after 15 minutes without traffic and wakes on the next request, so login and API requests can be delayed after idle periods. For production use, select an always-on API plan and configure monitoring and backups for the existing PostgreSQL database.
