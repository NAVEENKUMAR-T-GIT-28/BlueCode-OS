# BlueCode OS — local full-stack setup

This workspace has a React/Vite frontend and a modular Express API backed by Supabase PostgreSQL. Hunter searches and Gmail delivery use server-side configuration. Amazon SES campaign batches are coming soon. See backend/README.md for setup.

## 1. Configure and prepare the database

Use Node.js 20 or newer. In `backend/`, copy `.env.example` to `.env`, set distinct random `JWT_SECRET` and `ADMIN_JWT_SECRET` values, and configure `SUPABASE_URL` plus the server-only `SUPABASE_SERVICE_ROLE_KEY`. Apply the SQL migrations under `backend/supabase/migrations/` through `0013_remove_demo_email_seed.sql`. Apply only missing migrations on an existing database. Migration 0007 enforces one user per startup and stops safely if existing duplicate users need review. Migration 0008 updates the stored plan catalog to the approved prices and allowances. Migration 0010 stores Gmail credentials encrypted and records email tracking in PostgreSQL. Migration 0013 removes sample outreach and the unused mock mail events table.

## 2. Start the API

```powershell
cd backend
npm install
npm run dev
```

The modular API listens on port 4000 by default. `GET /api/health` checks process liveness; `GET /api/ready` checks database access and migration version. Scalar's “Try it” target follows `PORT` from `backend/.env`.

## 3. Add the database-backed demo workspace

In `backend/.env`, set `DEMO_USER_EMAIL`/`DEMO_USER_PASSWORD` and `ADMIN_USER_EMAIL`/`ADMIN_USER_PASSWORD`, then run:

```powershell
npm run seed:demo
```

This imports the existing sample workspace, prospects, and activities into Postgres without creating sample outreach drafts or replies. It skips a workspace that already has prospects. Sign in from the frontend with the configured demo email and password.

## 4. Start the frontend

```powershell
cd ../frontend
npm install
npm run dev
```

The frontend calls the backend URL in `VITE_API_URL` directly. Copy `frontend/.env.example` to `frontend/.env.local`; the default is `http://127.0.0.1:4000/api`. Set `VITE_USE_MOCK=true` only when you deliberately want the browser-only local mock store.

## API and troubleshooting

- OpenAPI JSON: `http://localhost:4000/openapi.json`
- Interactive reference: `http://localhost:4000/reference`
- Endpoint formats and manual smoke steps: `backend/docs/API.md` and `backend/docs/SMOKE_TEST.md`
- The server role key bypasses RLS; protected handlers must keep their `startup_id` filters.
- HTTP errors use `{ success: false, error, code, requestId, details? }`.
- No external integration call is performed. Mock lookup/draft/mail actions read or write tenant-scoped Postgres data.

