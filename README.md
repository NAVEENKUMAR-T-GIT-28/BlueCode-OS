# BlueCode OS

React + Vite founder/admin frontend with a modular Express API and Supabase PostgreSQL backend.

## Run locally

1. Follow [FULLSTACK_SETUP.md](FULLSTACK_SETUP.md) to configure Supabase, apply migrations, seed sample workspace data, and start the backend.
2. Start the single frontend from `frontend/` with `npm install` and `npm run dev`.
3. Open the Vite URL printed in the terminal. `/pages` opens the frontend page gallery; `/admin` opens the admin preview.

## Founder workflow

Sign in or create an account → company setup → ICP builder → ICP review and approval → booking setup → dashboard. Protected frontend requests use the Bearer token returned by the backend.

## Included founder pages

Dashboard, company and ICP setup, prospects, prospect intelligence, leads, decision makers, outreach, follow-ups, next best action, pipeline, reports, and settings.

## Backend scope

The backend stores account, workspace, ICP, prospect, decision-maker, outreach, reply, follow-up, activity, legal acceptance, plan, and usage data in PostgreSQL. Provider-facing actions use database-backed mock records. No external AI, prospecting, mailbox, or payment API is called.

See [backend/README.md](backend/README.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), and [FULLSTACK_SETUP.md](FULLSTACK_SETUP.md) for architecture and local setup. Never add secrets to the frontend or commit `.env` files.
