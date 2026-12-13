# BlueCode OS - Database Architecture

## Schema 40 local discovery reference

[Canonical SQL](../../../backend/supabase/01_schema.sql) and the [38→39 migration](../../../backend/supabase/upgrade_38_to_39.sql) remain historical references; the 39→40 migration is the current byte-exact canonical suffix. Owner reports hosted schema 39; schema 40 is local only. The local chain is [35→36](../../../backend/supabase/upgrade_35_to_36.sql), [36→37](../../../backend/supabase/upgrade_36_to_37.sql), [37→38](../../../backend/supabase/upgrade_37_to_38.sql) 38→39 and [39→40](../../../backend/supabase/upgrade_39_to_40.sql). Deployment requires separate owner authorization.

| Version | Durable state | Integrity boundary |
|---|---|---|
| 36 | `usage_events` holds the request and claim hashes, trace ID, claim time and dispatch marker. | One workspace operation and original subscription. Only an eligible owner may dispatch once. |
| 37 | `ai_execution_results.execution_id` is the primary key and references `usage_events.id`. | Validated private JSONB and confirmed receipt commit together. No legacy result backfill. |
| 38 | `ai_business_applications` records intent, bound execution and applied effect. Its unique execution FK targets `usage_events`. | Exact Founder, target, settings, fingerprints and revision bind the effect. The effect and application marker commit together. |
| 38 | `followup_sequences.generation_epoch` and `mailbox_connections.generation_identity` fence pending work. | Pause or mailbox replacement invalidates stale work. Normal credential refresh preserves eligibility. |
| 39 | `ai_rate_cards` holds immutable server pricing versions. The ledger stores the snapshot in `runtime_ai.pricing` and exact INR in the paid receipt. | Operator-only, no seeded rates. Snapshot attribution is JSONB, with no new foreign key. [BC-07 accounting](../lld/BC-07-subscription-billing-management.md#schema-40-commercial-accounting) describes settlement. |

| 40 | `hunter_requests.dispatched_domain` stores the reserved domain; updates are rejected. | HTTP 451 uses the stored domain; historical null identity is held for reconciliation. No backfill or new FK. |

Applications recover confirmed output through restricted RPCs. New effects require a current entitlement and eligible source. Renewal recovery requires explicit authorization against the named period. AI accounting stays with the original period. Direct application-role mutation is restricted. Suppression writers and application checks share transaction-scoped domain locks. See the [workflow contract](../lld/BC-03-ai-intelligence.md#16-schema-38-business-applications) and [local evidence](../../BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b3-and-b4-local-reliability-closure).

## Catalog inventory

Schema 39 catalog evidence established 44 tables, 541 columns and 75 foreign key constraints. Schema 40 adds one nullable text column. The source-derived inventory is **44 tables, 542 columns and 75 foreign key constraints**; independent schema 40 catalog comparison remains pending. The overview shows 228 fields including all key endpoints. Both editable sources expand composite constraints into 129 column links. Two pairs occur in multiple constraints, giving 127 distinct links. Each WebP uses one arrow per constraint from referencing to referenced table.

## Database overview

[Editable Eraser source](schema-40-overview.eraser)

![Database overview](schema-40-overview.webp)

## Full database schema

[Editable Eraser source](schema-40-full.eraser)

![Full database schema](schema-40-full.webp)

## Module classification

- Blue: Identity and workspace
- Green: Subscription and accounting
- Purple: Prospect discovery and AI
- Orange: Outreach and Gmail
- Yellow: Follow-ups and tracking
- Grey: Admin

## Maintenance

Update canonical SQL, verify migration contracts, update both editable diagrams and regenerate lossless WebP images for each schema change. Keep only the latest pair of sources and exports. Earlier versions remain in Git history. Read the public catalog from both disposable paths with `pg_class`, `pg_attribute`, `pg_index` and `pg_constraint`. Pair `conkey` and `confkey` by ordinality and preserve composite groups. Check both Eraser files against the catalog. Render the established left-to-right layout with the module colors above. The schema 40 lossless exports use Graphviz and Pillow. No project dependency was added.

Run `backend/supabase/maintenance/recovery_limits_cleanup.sql` periodically in separate transactions (proposed daily, repeat batches until fewer than 1000 deleted). Automatic scheduling is not installed.

## Limitations

Composite foreign keys are represented as individual column links. RLS, grants, triggers, functions, indexes and check constraints are not fully represented. Canonical SQL remains authoritative. Verify hosted function ownership, effective grants, Unicode collation availability, private result retention, deletion and backup policy before deployment. Live old-session revocation and deferred rate-limiter improvements remain open.
