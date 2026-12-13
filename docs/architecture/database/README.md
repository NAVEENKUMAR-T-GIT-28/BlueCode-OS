# BlueCode OS - Database Architecture

## Hosted schema 35 and local schema 37

PostgreSQL / Supabase. Schema 35 is hosted; lifecycle RPC permissions and readiness verified. Stable baseline `219b804`. The diagrams below describe accepted local schema 37.

Local [35→36 migration](../../../backend/supabase/upgrade_35_to_36.sql) extends `usage_events` with `ai_request_hash`, `ai_claim_hash`, `ai_trace_id`, `ai_claimed_at` and `ai_dispatched_at`. The primary key, tenant operation constraint and original subscription FK are reused. Only the service role may call the new claim, dispatch and settlement RPCs from application roles. The ownership trigger prevents direct service-role writes to managed executions. [B1 transitions and deployment caveats](../../BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b1-durable-execution-ownership) document legacy compatibility and the B1 ownership contract. Hosted migration remains deferred.

The authoritative definition is [01_schema.sql](../../../backend/supabase/01_schema.sql). Schema 34 adds `subscriptions.payment_reference` (unique, nullable) and lifecycle RPCs. Schema 35 adds a reservation identity trigger and updates allowance functions; no new tables or foreign keys. Schema 33 recovery tables and fields remain.

Schema 37 adds `ai_execution_results` (execution_id PK/FK to usage_events.id, result JSONB, created_at). Atomic completion and restricted retrieval preserve original accounting and prevent inference replay. See [B2 evidence](../../BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b2--atomic-result-persistence-and-recovery-2026-12-13).

## Database overview

[Editable Eraser source](schema-37-overview.eraser)

![Database overview](schema-37-overview.webp)

## Full database schema

[Editable Eraser source](schema-37-full.eraser)

![Full database schema](schema-37-full.webp)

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
