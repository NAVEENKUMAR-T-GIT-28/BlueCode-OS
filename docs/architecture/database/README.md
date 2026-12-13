# BlueCode OS - Database Architecture

## Current schema 35

PostgreSQL / Supabase. Schema 35 is hosted; lifecycle RPC permissions and readiness verified. Stable baseline `cd7c3a7`; BC-07 checkpoint pending promotion.

The authoritative definition is [01_schema.sql](../../../backend/supabase/01_schema.sql). Schema 34 adds `subscriptions.payment_reference` (unique, nullable) and lifecycle RPCs. Schema 35 adds a reservation identity trigger and updates allowance functions; no new tables or foreign keys. Schema 33 recovery tables and fields remain.

## Database overview

[Editable Eraser source](schema-35-overview.eraser)

![Database overview](schema-35-overview.webp)

## Full database schema

[Editable Eraser source](schema-35-full.eraser)

![Full database schema](schema-35-full.webp)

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
