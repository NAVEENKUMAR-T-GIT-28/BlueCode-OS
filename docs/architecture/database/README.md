# BlueCode OS - Database Architecture

## Current schema 33

PostgreSQL / Supabase. Schema 33 was migrated to the hosted database and password recovery was verified live. Source checkpoint: `ccf0bf7` (`checkpoint/bc01-schema-33`).

The authoritative definition is [01_schema.sql](../../../backend/supabase/01_schema.sql). Schema 33 adds `recovery_limits` and three `auth_challenges` columns: `purpose`, `delivery_state`, `invalidated_at`.

## Database overview

[Editable Eraser source](schema-33-overview.eraser)

![Database overview](schema-33-overview.webp)

## Full database schema

[Editable Eraser source](schema-33-full.eraser)

![Full database schema](schema-33-full.webp)

## Module classification

- Blue: Identity and workspace
- Green: Subscription and accounting
- Purple: Prospect discovery and AI
- Orange: Outreach and Gmail
- Yellow: Follow-ups and tracking
- Grey: Admin

## Maintenance

Update canonical SQL, verify migration contracts, update both editable diagrams and regenerate lossless WebP images for each schema change. Images are rendered from the Eraser sources using Graphviz; editable sources can be opened in Eraser. Previous versions remain in Git history.

Run `backend/supabase/maintenance/recovery_limits_cleanup.sql` periodically in separate transactions (proposed daily, repeat batches until fewer than 1000 deleted). Automatic scheduling is not installed.

## Limitations

Composite foreign keys are represented as individual column links. RLS, grants, triggers, functions, indexes and check constraints are not fully represented. Canonical SQL remains authoritative. Live old-session revocation and deferred rate-limiter improvements remain open.
