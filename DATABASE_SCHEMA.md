# BlueCode OS database schema

## Authoritative database

The modular API uses **Supabase PostgreSQL**. The canonical, versioned schema is in `backend/supabase/migrations/`:

1. `0001_initial_schema.sql` creates the normalized tenant and workflow schema, plans, indexes, constraints, timestamps, and initial row-level security.
2. `0002_atomic_registration.sql` creates the atomic startup, owner, and trial registration function.
3. `0003_legal_consents_and_mock_services.sql` records registration agreements and adds tenant-scoped mailbox state and mock email activity storage.
4. `0004_workspace_documents.sql` normalizes small company documents uploaded in Startup Setup.
5. `0005_admin_mock_dataset.sql` stores legacy synthetic preview records (no longer used by the live admin console).
6. `0006_dedicated_admin_system.sql` creates a separate Super Admin identity table, revocable admin sessions, and admin audit log.
7. `0007_one_user_per_startup.sql` enforces one founder/workspace user per startup with a unique database index.
8. `0008_correct_subscription_plans.sql` aligns plan prices and usage allowances with the approved subscription cards.
9. `0009_hunter_campaigns.sql` adds Hunter data-retention controls and approved campaign records.
10. `0010_gmail_tracker.sql` stores encrypted Gmail credentials, tracked email records and reply-event links in PostgreSQL.
11. `0011_service_role_plan_access.sql` grants the backend service role access to the plan catalog.
12. `0012_service_role_table_access.sql` grants the backend service role access to public tables and sequences, including future objects.
13. `0013_remove_demo_email_seed.sql` removes seeded sample outreach and drops the unused mock mail events table.

The old root `schema.sql` proposal is no longer authoritative. Do not apply archived MongoDB setup documents or `reference/old-sql` migrations to this backend.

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

Each startup can have exactly one founder/workspace row in `users`. A unique index on `users.startup_id` enforces this for every database write, including concurrent registrations. Migration `0007` stops with a list of duplicate startup IDs if existing data needs cleanup; it does not delete users automatically.

Every business record is scoped by `startup_id`. Child records use composite tenant foreign keys where applicable. The API uses the Supabase service key, so every protected query filters by the verified startup ID or proves ownership first. RLS is enabled as defense in depth; the service key bypasses it.

Small presentation-only fields remain in `ui` JSONB columns, while queryable fields and relationships remain normalized. The `/api/workspace` adapter translates between the frontend's `data` object and these tables. Company documents are stored as tenant rows and constrained to the limits already presented in the UI.

## Applying migrations

For a new Supabase project, run all migrations in numerical order. For an existing project, back it up, confirm earlier migrations, and apply only missing files. Apply `0003` before current registration, `0004` before document uploads, `0006` before seeding or signing in as a Super Admin, `0007` to enforce one user per startup, and `0008` to align the stored plan catalog.

`/api/ready` checks for schema version 10. Never commit `.env` or expose `SUPABASE_SERVICE_ROLE_KEY` or `ADMIN_JWT_SECRET`.

## Development sample data

`npm run seed:demo` creates or reuses `DEMO_USER_EMAIL`, loads founder sample records, and creates or refreshes a separate `admin_users` Super Admin using `ADMIN_USER_EMAIL` and `ADMIN_USER_PASSWORD`. Admin credentials are never inserted into founder `users`; no startup or subscription is created for the administrator. Seeding is development-only. No provider calls are made.

