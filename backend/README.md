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

For database installation and upgrades, follow the [baseline and migration instructions](supabase/README.md).

Development requires `PORT=4000` and frontend port 5173. The bind address comes from `HOST`. Set `VITE_API_URL` in `frontend/.env.local` to the complete API base URL, including `/api` (for example, `http://127.0.0.1:4000/api`). Scalar derives its “Try it” host from the same backend `PORT` value.

To load the sample founder workspace and create the separate Super Admin, first register the development Founder through the agreement review screen. Set `DEMO_USER_EMAIL` to that account and `ADMIN_USER_EMAIL`/`ADMIN_USER_PASSWORD` in `.env`, then run `npm run seed:demo`. The seed imports prospects and activities without creating sample email drafts or replies. To create only the administrator, run `npm run seed:admin`. The admin is inserted into `admin_users`, never into founder `users`; rerunning the seed refreshes its password and revokes old sessions. Seeding is disabled in production and founder seeding skips a workspace that already has prospect records.

The sample local admin login from `.env.example` is `admin@bluecode.com` / `admin@123`. This weak sample password is for local development only; replace it before seeding any shared environment. Admin login is at `/admin/login`, uses a separate JWT secret and revocable eight-hour sessions, and does not create a founder workspace. For a one-time SQL seed, see `docs/ADMIN_SEED.sql`.

- Liveness: `GET http://127.0.0.1:4000/api/health`
- Readiness including schema: `GET http://127.0.0.1:4000/api/ready`
- OpenAPI JSON: `GET http://127.0.0.1:4000/openapi.json`
- Interactive API reference: `http://127.0.0.1:4000/reference`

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

The campaign schema requires pg_cron for scheduled removal of expired Hunter data. Set HUNTER_API_KEY in backend/.env and restart the API. The existing Prospects and Decision Makers pages use the authenticated search routes. Discover can return domain/name only; missing attributes receive zero points. Fit requires 70/100 for contact selection. A domain-level 451 suppresses the whole domain. Review hunter_requests for upstream attempts and HTTP statuses. A null credit amount means Hunter did not report the cost; reconcile against the Hunter account before setting a production spend budget.

## Development port checks

Local Founder and HostedRC are mutually exclusive. Both use `http://127.0.0.1:5173` and `http://127.0.0.1:4000/api`. The launcher checks both ports before Docker or provider setup. If a port is occupied, inspect the reported PID. Stop only an instance you own with the matching launcher mode. Neither mode changes an existing environment file.

The standalone Admin frontend keeps strict port 5174 and proxies `/api/admin` to Express on port 4000. Its origin and authentication remain separate from Founder. The independent passive Next.js preview uses 5172. The isolated mock backend uses 4199. Neither is an Express fallback or a permitted live Founder origin. From the BlueCode OS root, use `node backend/scripts/check-app-ports.mjs preview` and `node backend/scripts/check-app-ports.mjs mock` before running the separate preview tools. These checks only inspect availability. They do not start either service. Temporary test listeners use ephemeral ports.

## Gmail and the email tracker

Set EMAIL_PROVIDER=GMAIL_API in backend/.env. Enable the Gmail API in Google Cloud and create a Web application OAuth client. Enter GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. For the direct backend callback, register http://127.0.0.1:4000/api/mail/auth/callback in Google Cloud and set GOOGLE_REDIRECT_URI to that exact value. Set VITE_API_URL=http://127.0.0.1:4000/api and use http://127.0.0.1:5173 for the frontend so the callback cookie returns to the same host. Use same-site HTTPS URLs for this flow in production. Existing installations using the authenticated frontend callback can keep their registered /oauth/gmail/callback URL and current environment. Add your test mailbox to the consent screen when using Google's testing mode. Gmail requests send and read-only scopes. Set TOKEN_ENCRYPTION_KEY to 32 random bytes encoded as 64 hex characters and retain it across restarts. For public open and click tracking, set PUBLIC_TRACKING_URL to the HTTPS origin forwarding to the backend (omit /api). With this value empty, email and Gmail thread checks still work.

Connect Gmail in Settings. In Outreach, approve a draft for a controlled recipient and send it. Refresh history reloads saved events. Sync checks Gmail for replies and delivery failures. Send confirmed replies from the same conversation. Submission means Gmail accepted a message. Content scanners and Gmail image proxies can generate tracking events. Disconnecting deletes the local credential. To withdraw the Google-side grant, remove the app from the Google account's third-party connections.

EMAIL_PROVIDER=AMAZON_SES exposes the coming-soon state. No SES worker starts.
