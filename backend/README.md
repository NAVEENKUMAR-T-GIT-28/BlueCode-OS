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

Apply `supabase/migrations/0001_initial_schema.sql` through `0013_remove_demo_email_seed.sql` in order for a new database. On an existing database, confirm earlier migrations and apply only missing files. Migration 0007 refuses to proceed if startups already have multiple founder users; resolve those duplicates before retrying. Migration 0008 updates prices and allowances in the database plan catalog. Migration 0012 grants the backend service role access to existing public tables and sequences and sets defaults for future objects. Migration 0013 removes seeded sample outreach and the unused mock mail events table. The repository does not apply migrations automatically.

The backend bind address and port come from `HOST` and `PORT` in `.env` (defaults: `0.0.0.0:4000`). Set `VITE_API_URL` in `frontend/.env.local` to the complete API base URL, including `/api` (for example, `http://127.0.0.1:4000/api`). Scalar derives its “Try it” host from the same backend `PORT` value.

To load the sample founder workspace and create the separate Super Admin, set `DEMO_USER_EMAIL`/`DEMO_USER_PASSWORD` and `ADMIN_USER_EMAIL`/`ADMIN_USER_PASSWORD` in `.env`, then run `npm run seed:demo`. The seed imports prospects and activities without creating sample email drafts or replies. To create only the administrator, run `npm run seed:admin`. The admin is inserted into `admin_users`, never into founder `users`; rerunning the seed refreshes its password and revokes old sessions. Seeding is disabled in production and founder seeding skips a workspace that already has prospect records.

The sample local admin login from `.env.example` is `admin@bluecode.com` / `admin@123`. This weak sample password is for local development only; replace it before seeding any shared environment. Admin login is at `/admin/login`, uses a separate JWT secret and revocable eight-hour sessions, and does not create a founder workspace. For a one-time SQL seed, see `docs/ADMIN_SEED.sql`.

- Liveness: `GET http://localhost:4000/api/health`
- Readiness including schema: `GET http://localhost:4000/api/ready`
- OpenAPI JSON: `GET http://localhost:4000/openapi.json`
- Interactive API reference: `http://localhost:4000/reference`

## Architecture

Feature modules are mounted by `src/bootstrap/modules.js`. They cover authentication, workspace compatibility, startup profile, ICP, prospects, outreach, Gmail tracking, dashboard and database-backed internal services. The API uses normalized tables; `/api/workspace` is the adapter for the current UI state shape.

## Security and scope

- JWTs are signed with HS256 and use issuer/audience checks. Protected requests refresh the user, startup and subscription state from Postgres.
- The server-only Supabase service key bypasses RLS. Every business query must filter by the authenticated `startupId` or verify parent ownership before using child IDs.
- Passwords are stored as bcrypt hashes. Registration records the four versioned demo agreements atomically with the user/startup/trial.
- The frontend stores the returned access token and sends it as a Bearer token. Stateless logout clears it on the client.
- `POST /outreach/ai/generate/:id` uses deterministic mock behavior. Gmail sends and tracking use the configured mailbox.
- Hunter searches require a provider key. Gmail is the active manual email provider. Amazon SES batch delivery is coming soon.
- Founder registration always creates a tenant-scoped `users.role = 'owner'` account. Super Admins use the separate `admin_users` table, `ADMIN_JWT_SECRET`, `/api/admin/auth/*` routes, and session validation. All `/api/admin/*` management endpoints require that dedicated Super Admin session.
- Rate limits use the Express in-memory store. Use a shared store before running multiple production instances.

See `docs/API.md` for request/response formats and `docs/SMOKE_TEST.md` for a manual verification sequence.



## Hunter search and campaign setup

Run migrations through 0010 on a development Supabase project. Migration 0009 requires pg_cron for scheduled removal of expired Hunter data. Set HUNTER_API_KEY in backend/.env and restart the API. The existing Prospects and Decision Makers pages use the authenticated search routes. Discover can return domain/name only; missing attributes receive zero points. Fit requires 70/100 for contact selection. A domain-level 451 suppresses the whole domain. Review hunter_requests for upstream attempts and HTTP statuses. A null credit amount means Hunter did not report the cost; reconcile against the Hunter account before setting a production spend budget.

Monthly campaign template approvals remain available. Automatic campaign delivery is paused while Amazon SES is coming soon.

## Gmail and the email tracker

Apply migration 0010 after 0009. Set EMAIL_PROVIDER=GMAIL_API in backend/.env. Enable the Gmail API in Google Cloud and create a Web application OAuth client. Enter GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Register GOOGLE_REDIRECT_URI exactly as the frontend Gmail callback URL (local default http://localhost:5173/oauth/gmail/callback). Add your test mailbox to the consent screen when using Google's testing mode. Gmail requests send and read-only scopes. Set TOKEN_ENCRYPTION_KEY to 32 random bytes encoded as 64 hex characters and retain it across restarts. For public open and click tracking, set PUBLIC_TRACKING_URL to the HTTPS origin forwarding to the backend (omit /api). With this value empty, email and Gmail thread checks still work.

Restart the API, open Settings, connect Gmail, and send to a controlled recipient. Settings shows tracked messages and unique image/link requests. Refresh tracker reloads saved events. Check Gmail thread imports matching replies and failure notices in that conversation. Send replies from the tracker. Submission means Gmail accepted a message. Content scanners and Gmail image proxies can generate tracking events. Disconnecting deletes the local credential. To withdraw the Google-side grant, remove the app from the Google account's third-party connections.

EMAIL_PROVIDER=AMAZON_SES exposes the coming-soon state. No SES worker starts.
