# BlueCode OS Backend

JavaScript ES modules · Node.js 20+ · Express 4 · Supabase PostgreSQL · Scalar API Reference.

## Run locally

```powershell
Copy-Item .env.example .env
# Set a unique JWT_SECRET (32+ random characters), SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY from your Supabase project settings.
npm install
npm run dev
```

The API refuses to start while template credentials remain configured. Get the project URL and `service_role` key from Supabase **Project Settings → API**. Never use the service role key in the frontend. If Supabase is not configured yet, login and registration cannot use the database.

Apply `supabase/migrations/0001_initial_schema.sql` through `0009_hunter_campaigns.sql` in order for a new database. On an existing database, confirm earlier migrations and apply only missing files. Migration 0007 refuses to proceed if startups already have multiple founder users; resolve those duplicates before retrying. Migration 0008 updates prices and allowances in the database plan catalog. The repository does not apply migrations automatically.

The backend bind address and port come from `HOST` and `PORT` in `.env` (defaults: `0.0.0.0:4000`). Set `VITE_API_URL` in `frontend/.env.local` to the complete API base URL, including `/api` (for example, `http://127.0.0.1:4000/api`). Scalar derives its “Try it” host from the same backend `PORT` value.

To load the existing frontend mock founder workspace and create the separate Super Admin, set `DEMO_USER_EMAIL`/`DEMO_USER_PASSWORD` and `ADMIN_USER_EMAIL`/`ADMIN_USER_PASSWORD` in `.env`, then run `npm run seed:demo`. To create only the administrator, run `npm run seed:admin`. The admin is inserted into `admin_users`, never into founder `users`; rerunning the seed refreshes its password and revokes old sessions. Seeding is disabled in production and founder seeding skips a workspace that already has prospect records.

The sample local admin login from `.env.example` is `admin@bluecode.com` / `admin@123`. This weak sample password is for local development only; replace it before seeding any shared environment. Admin login is at `/admin/login`, uses a separate JWT secret and revocable eight-hour sessions, and does not create a founder workspace. For a one-time SQL seed, see `docs/ADMIN_SEED.sql`.

- Liveness: `GET http://localhost:4000/api/health`
- Readiness including schema: `GET http://localhost:4000/api/ready`
- OpenAPI JSON: `GET http://localhost:4000/openapi.json`
- Interactive API reference: `http://localhost:4000/reference`

## Architecture

Feature modules are mounted by `src/bootstrap/modules.js`. They cover authentication, workspace compatibility, startup profile, ICP, prospects, outreach, dashboard and database-backed internal mocks. The API uses normalized tables; `/api/workspace` is the adapter for the current UI state shape.

## Security and scope

- JWTs are signed with HS256 and use issuer/audience checks. Protected requests refresh the user, startup and subscription state from Postgres.
- The server-only Supabase service key bypasses RLS. Every business query must filter by the authenticated `startupId` or verify parent ownership before using child IDs.
- Passwords are stored as bcrypt hashes. Registration records the four versioned demo agreements atomically with the user/startup/trial.
- The frontend stores the returned access token and sends it as a Bearer token. Stateless logout clears it on the client.
- `POST /ai/draft` and `/mail/*` use workspace database records or deterministic mock behavior. Mail mock events are recorded; no email is sent.
- Hunter searches require a provider key. Campaign delivery requires explicit SES configuration.
- Founder registration always creates a tenant-scoped `users.role = 'owner'` account. Super Admins use the separate `admin_users` table, `ADMIN_JWT_SECRET`, `/api/admin/auth/*` routes, and session validation. All `/api/admin/*` management endpoints require that dedicated Super Admin session.
- Rate limits use the Express in-memory store. Use a shared store before running multiple production instances.

See `docs/API.md` for request/response formats and `docs/SMOKE_TEST.md` for a manual verification sequence.



## Hunter search and campaign setup

Run migrations through 0009 on a development Supabase project. Migration 0009 requires pg_cron for scheduled removal of expired Hunter data. Set HUNTER_API_KEY in backend/.env and restart the API. The existing Prospects and Decision Makers pages use the authenticated search routes. Discover can return domain/name only; missing attributes receive zero points. Fit requires 70/100 for contact selection. A domain-level 451 suppresses the whole domain. Review hunter_requests for upstream attempts and HTTP statuses. A null credit amount means Hunter did not report the cost; reconcile against the Hunter account before setting a production spend budget.

For campaign activation, set plans.monthly_template_approvals to the agreed positive cap for each applicable plan, and provision a campaign_senders row per participating startup with its own SES-verified address. Use the Outreach page to approve reusable templates. The latest template for the customer billing cycle is used. Sending requires AWS CLI v2 on PATH, its configured region and SES credentials, and SES_BATCH_ENABLED=true. Each backend worker processes up to ten eligible initial emails every fifteen minutes. Confirm eligibility, verified evidence and opt-outs with development recipients before enabling. Review claimed or review_required deliveries manually after a crash or ambiguous provider failure. Follow-up sending remains separate.
