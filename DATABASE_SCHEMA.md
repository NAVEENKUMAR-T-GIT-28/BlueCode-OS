# BlueCode OS database schema

## Authoritative database

The modular API uses **Supabase PostgreSQL**. The canonical, versioned schema is in `backend/supabase/migrations/`:

| Order | Baseline file | Responsibility |
| --- | --- | --- |
| 1 | `0014_workspace.sql` | Tenants, founder accounts, plans, prospects, outreach, registration and documents |
| 2 | `0015_admin_and_campaigns.sql` | Admin accounts, Hunter usage, campaigns and the pg_cron retention job |
| 3 | `0016_gmail_and_access.sql` | Gmail tracking, backend grants and API readiness |

Migration `0017_followup_sequences.sql` follows the baseline. It links each sequence to an original Gmail message and outreach, stores stage timing and approval, and records transition history. Apply `0018_followup_deadlines.sql` next to enable the final reply check and draft expiration. The sequence stores `completed_no_reply` when its deadline passes without a reply.

Apply `0019_hunter_contact_refresh.sql` after 0018 to preserve contact IDs when refreshing Hunter decision makers.

## Main tables

| Area | Tables | Purpose |
| --- | --- | --- |
| Identity and tenants | `users`, `startups` | Account credentials, roles, workspace profile, lifecycle status |
| Plans and usage | `plans`, `subscriptions`, `usage_events` | Trial/plan state and usage event records |
| ICP | `icps` | Company size, industries, roles, geography, pains, approval |
| Prospects | `prospects`, `prospect_signals`, `decision_makers` | Tenant-owned companies and normalized evidence/contact rows |
| Outreach | `outreach`, `outreach_replies`, `follow_ups`, `mail_messages` | Drafts, replies, follow-up state and Gmail message tracking |
| Workspace files | `documents` | Tenant-owned file metadata and small preview data (maximum 1 MB per file, 1.5 MB per workspace) |
| Audit and activity | `activities`, `audit_events`, `legal_acceptances` | User-visible events, security audit, versioned agreement acceptance |
| Email provider | `mailbox_connections`, `mail_messages`, `mail_observations` | Encrypted Gmail connection, submitted messages and open, click, reply and bounce observations |
| Website administrators | `admin_users`, `admin_sessions`, `admin_audit_events` | Separate control-plane identities; never stored in founder `users` or attached to a startup |

Each startup can have exactly one founder/workspace row in `users`. A unique index on `users.startup_id` enforces this for every database write, including concurrent registrations.

Every business record is scoped by `startup_id`. Child records use composite tenant foreign keys where applicable. The API uses the Supabase service key, so every protected query filters by the verified startup ID or proves ownership first. RLS is enabled as defense in depth; the service key bypasses it.

Small presentation-only fields remain in `ui` JSONB columns, while queryable fields and relationships remain normalized. The `/api/workspace` adapter translates between the frontend's `data` object and these tables. Company documents are stored as tenant rows and constrained to the limits already presented in the UI.

## Applying migrations

- **Empty Supabase project:** run the three baseline files in the table above, then apply 0017 through 0019 in order. Each file commits as one transaction. The project needs pgcrypto, pg_cron, and the standard Supabase roles.
- **Existing project through 0013:** the three files represent the schema you already have. Skip all three. Apply 0017 through 0019 in order to enable follow-up scheduling.
- **Partially migrated project:** use your deployment record to identify the last successful migration. Extract [the original migrations](backend/supabase/history/0001-0013.zip) and apply only the missing originals through 0013, in order. Then follow the existing-project instructions. The original 0013 includes a demo-data cleanup; review its scope before applying.
- **Supabase CLI migration history:** before pushing future changes to a linked project with the old ledger, back up and compare its schema to a fresh baseline. Reconcile the ledger using `supabase migration repair` on the verified project: mark only recorded, superseded versions 0001–0013 as reverted and 0014–0016 as applied. Check `supabase migration list` and `supabase db push --dry-run` before deploying. SQL Editor installations do not need ledger changes unless adopting CLI deployments.
- **Future changes:** append a new numbered migration for each deployable change. Keep released migrations immutable and ship any data backfill with the release that needs it.

`/api/ready` checks for schema version 10. Never commit `.env` or expose `SUPABASE_SERVICE_ROLE_KEY` or `ADMIN_JWT_SECRET`.

## Development sample data

`npm run seed:demo` creates or reuses `DEMO_USER_EMAIL`, loads founder sample records, and creates or refreshes a separate `admin_users` Super Admin using `ADMIN_USER_EMAIL` and `ADMIN_USER_PASSWORD`. Admin credentials are never inserted into founder `users`; no startup or subscription is created for the administrator. Seeding is development-only. No provider calls are made.

