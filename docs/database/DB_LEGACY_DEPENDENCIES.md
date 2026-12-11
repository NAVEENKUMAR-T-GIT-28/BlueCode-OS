# Compatibility dependencies

Phase 2 traced the JSON round trip through workspaceMap.js and confirmed that the follow-up worker reads prospect UI fields including doNotContact, unsubscribed, meetingBooked and replyReceived. See the updated field matrix for callers. These fields remain runtime dependencies.
| Field or object | Current dependency and proposed disposition |
|---|---|
| startups.ui | Workspace GET merges profile JSON and UI selections; PATCH merges older payloads. Relational columns are the target for mapped business properties; preserve UI-only keys. |
| prospects.ui, outreach.ui | Workspace serialization and compatibility mappers can carry UI-only state. Inventory actual keys before any backfill. |
| prospects.client_ref, outreach.client_ref | Synchronization matches client records to UUIDs. Prospect-reference lookup also uses scoped external references. Preserve both until all links use an alternative. |
| activities.client_ref | Per-tenant partial uniqueness supports activity synchronization and repeat submissions. |
| prospects.sync_hash, outreach.sync_hash | Synchronizer compares old and new payloads to avoid repeated writes. Removal changes write volume and retry behavior. |
| prospects.sort_order, outreach.sort_order | Aggregate workspace lists explicitly order by these columns, in opposite directions. |
| founder_profile_compat() | founder_profile_sync invokes it on JSON or mapped profile changes. Retire only after both old and new writers agree on every mapped value. |
| admin_mock_datasets | No named runtime consumer identified in the audited backend/Admin code. Its presence in canonical DDL means every install still creates it. Verify external read/write usage, export rows if present and obtain removal approval. |

Source paths are backend/src/modules/workspace/routes/index.js, backend/src/modules/workspace/shared/workspaceMap.js, backend/src/modules/workspace/services/demoSeed.js and backend/supabase/01_schema.sql. The browser fixture recorded zero workspace requests on the targeted page flows. Other callers and external clients remain possible. Inventory clients, compare read results, migrate writers, monitor fallback use, exercise old bookmarks and bulk synchronization, then request a separate removal decision.
