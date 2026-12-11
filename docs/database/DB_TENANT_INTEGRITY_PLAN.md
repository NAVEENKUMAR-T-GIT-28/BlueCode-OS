# Phase 2 tenant relationships
Run [read-only preflight](DB_UPGRADE_PREFLIGHT.sql) on an authorized snapshot. No live counts were obtained. The transactional [upgrade](../../backend/sql-upgrades/20261210_phase2.sql) validates existing rows before commit. Budget a deployment lock window for table scans and unique-index creation.

| Child | Baseline → selected invariant | History and PostgREST |
|---|---|---|
| usage_events and activities | Independent startup and user FKs → (user_id,startup_id) to users(id,startup_id). | NULL actor accepted. Deleting user clears actor only; startup retained. Original FK names retained. |
| legal_acceptances | Independent mandatory startup and user → same actor/tenant pair. | Original CASCADE on user deletion retained. Longer legal retention needs a separate policy. |
| audit_events | Optional user and startup with independent SET NULL. When both exist, same tenant required. Login audit currently allows a user without startup. | Deferred. Composite FK alone would skip user existence and deletion handling on these unscoped events. Proposed retain single FKs, add composite FK with NO ACTION and qualify user embeds by FK name. Validate deployed clients for ambiguous embeds and test deletion through both paths first. |
| activities.prospect_id | Historical UUID with no FK. Check separately for missing prospects and surviving prospects in another tenant. | Blocking parent deletion, clearing references or cascading feed rows each changes existing behavior. Preserve history pending decision. |
| outreach | Both links previously verified tenant independently. Contact must now match both prospect and tenant via decision_makers(id,prospect_id,startup_id). | Optional contact; its deletion clears decision_maker_id only. Direct prospect cascade retained. |
| campaign_templates | Founder and tenant independently referenced → composite founder/tenant FK. | Parent user deletion stays restricted while templates exist. |
| campaign_deliveries | Independent template and prospect → two composite FKs sharing mandatory startup_id. | Existing matching rows derive tenant from template. A mismatch aborts. BEFORE INSERT fills an omitted tenant for legacy claim RPCs. Explicit wrong tenant fails. Both cascades retained. |
| followup_sequences | Original message FK previously checked ID only → mail_messages(id,outreach_id,startup_id). | Same outreach and same tenant required. Original/message and outreach deletion cascades remain. App projections now use the retained FK name for PostgREST. |

The SQL fixture exercises mismatches, contact removal, cascade through outreach/template, surviving mail history, actor nulling and legal cascade. Before deploying outside the repository, find external clients that use column-only embedding hints for widened relationships.
