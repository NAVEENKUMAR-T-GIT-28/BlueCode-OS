# BlueCode OS

React + Vite founder/admin frontend with a modular Express API and Supabase PostgreSQL backend.

## Run locally

1. Follow [FULLSTACK_SETUP.md](docs/FULLSTACK_SETUP.md) to configure Supabase, install the fresh schema and reference catalog, and start the backend.
2. Start the Founder app from `frontend/` with `npm install` and `npm run dev`.
3. Open the Vite URL printed in the terminal. `/pages` opens the frontend page gallery; start the standalone Admin app with `npm ci` and `npm run dev` in `admin/`.

## Founder workflow

Sign in or create an account → company setup → ICP builder → ICP review and approval → booking setup → dashboard. Protected frontend requests use the Bearer token returned by the backend.

## Included founder pages

Dashboard, company and ICP setup, prospects, prospect intelligence, leads, decision makers, outreach, follow-ups, next best action, pipeline, reports, and settings.

## Backend scope

The backend stores account, workspace, ICP, prospect, decision-maker, outreach, reply, follow-up, activity, legal acceptance, plan, and usage data in PostgreSQL. Gmail and Hunter operational routes can contact providers when configured. For validation use a disposable database and synthetic providers. See docs/DEVELOPMENT_STATUS.md for release gates.

See [backend/README.md](backend/README.md), [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md), and [FULLSTACK_SETUP.md](docs/FULLSTACK_SETUP.md) for architecture and local setup. Never add secrets to the frontend or commit `.env` files.

## Standalone Admin

[Implementation checkpoint](docs/admin/ADMIN_IMPLEMENTATION_PROGRESS.md) · [Deployment guide](docs/admin/ADMIN_DEPLOYMENT_GUIDE.md) · [Validation](docs/admin/ADMIN_VALIDATION_REPORT.md)
