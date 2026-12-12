# Admin API optimization

Chrome recorded zero dashboard summary requests on entry to Users, Startups, Workspaces and Subscriptions. Each page requested its directory and summary. Users also requested the plan catalog on the first visit. Subsequent directory visits shared it within the same Admin session.

## Before and after

Completed application GETs on first entry, in navigation order. Bytes are Chrome's encoded transfer sizes including headers. The table excludes preflights, detail views, interactions and cancelled requests.

| Page | GETs before | GETs after | Bytes before | Bytes after |
| --- | ---: | ---: | ---: | ---: |
| Users | 3 | 3 | 7,275 | 6,605 |
| Startups | 3 | 2 | 7,247 | 3,746 |
| Workspaces | 3 | 2 | 7,247 | 3,746 |
| Subscriptions | 2 | 2 | 4,322 | 3,603 |

The old directory components requested the platform dashboard to populate a few cards. Each plan filter also loaded the same catalog after remounting. The route key remains in place. Measurements used production builds. A deliberate rapid navigation under network latency caused Chrome to record the obsolete Users directory and summary requests as aborted. Development StrictMode can start and clean up effects twice. The loading hook checks its signal before starting work and aborts on unmount. [Before trace](ui-recovery/restored/browser-network.json) · [After trace](evidence/api-optimization/browser-network.json)

## Summary contracts and costs

Static routes precede parameterized detail routes. Exact counts use the same base tables and status predicates as the original dashboard. The user and workspace directory views remain responsible for listing rows. Reporting windows use the existing UTC conventions.

| GET under /api/admin | Returned metrics | JSON bytes | PostgREST requests including auth |
| --- | --- | ---: | ---: |
| dashboard, previous source for cards | Platform-wide dashboard | 773 | 3 |
| users/summary | Registered Founders, active and suspended workspaces, recorded trials | 101 | 6 |
| startups/summary and workspaces/summary | Registered, active and suspended workspaces | 83 each | 5 each |
| subscriptions/summary | Counts by recorded subscription status | 54 | 6 |
| reports/cards | Registered workspaces, initial submissions, recorded cost for the selected period | 171 | 5 |

Reports retains the existing public summary contract for other callers and uses the new cards projection in the UI. AI usage and Reports share the existing daily usage trend. The feature chart reads the existing activity aggregate. Neither chart invokes the full dashboard. Reports reuses the usage aggregate for recorded cost.

On the disposable database, one EXPLAIN ANALYZE run took 38.026 ms for the full dashboard and 0.099–0.407 ms for each individual exact-count statement used by the four directories. Those are database measurements on synthetic data. Express issues the independent counts concurrently. They require more PostgREST calls than the dashboard RPC and can observe separate snapshots during concurrent writes. Production latency and load remain unmeasured. No database function or migration is required. [API measurements](evidence/api-optimization/admin-performance.json) · [Database plans](evidence/api-optimization/summary-db-plans.json)

## Implementation and validation

- Backend changes are in `backend/src/modules/admin/routes/projections.js`, `backend/src/modules/admin/services/projections.js`, `backend/src/docs-openapi.js` and `backend/docs/openapi.json`. OpenAPI validation passed for 116 paths.
- The Admin service exposes named summary methods and shares in-flight plan catalog requests. Successful catalog reads expire after 60 seconds. Session changes and expiry invalidate the cache, failures are retryable, and the last reader leaving cancels an in-flight request. Paginated catalog browsing continues to use its directory endpoint.
- `UserManagement.jsx`, `AdminPages.jsx` and `DirectoryPanel.jsx` consume the narrow projections. The loading hook handles cancellation. Browser tests exercised plan and status filters, search, sorting, pagination, empty results, retry, workspace activation and suspension, and subscription changes followed by a refreshed card. Backend tests compared all returned summary fields against the previous dashboard.
- The production browser run exercised all 13 destinations, Admin login and logout, rejection of a revoked session and two-Founder isolation. All 73 Admin tests, 30 backend tests, four Founder validation scripts and both frontend builds passed. Both builds reported bundle-size warnings. [Backend test results](evidence/api-optimization/backend-tests.txt) · [Integration results](evidence/api-optimization/admin-integration.txt)
