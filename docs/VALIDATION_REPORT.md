# Final local validation

Historical RC1 record. Paths below describe that checkpoint. For the current layout and archive locations, see [the RC2 cleanup report](CLEANUP_RC2.md).

Release approval is pending a pg_cron-enabled rehearsal and reconciliation of the persistent migration ledger. Validation used a local PostgreSQL 18 cluster, Supabase-compatible database roles, PostgREST 16.8, the real Express app and headless Chrome. Workers were excluded from the live browser harness. Gmail and Hunter regressions used synthetic providers.

| Phase | Status | Evidence or remaining work |
|---|---|---|
| A — Backup and comparison | Passed | 32,184 archive members with file contents verified by SHA-256. Compared 322 source paths. The 23 modified counterparts match the independent baseline ZIP. |
| B — Backend architecture | Passed | Founder routes precede legacy routes, protected routes derive startup identity from authentication, and list queries use database filtering, ordering and pagination. The startup test compares registered routes with OpenAPI. |
| C — Defect correction | Passed | Explicit tenant child filters, session invalidation, booking comparison, due counts, priority filtering, usage window, and outreach save/approval compatibility. Sample approvals remain explicitly unavailable. |
| D — Migration review | Partially completed | Seven active migration files and 13 archived historical scripts. The Founder migration matches recovery byte for byte. Disposable SQL and permission checks passed. Persistent deployment ledger unavailable. |
| E — Database inventory | Passed | 31 physical tables and 37 foreign keys. Catalog records columns, types, constraints, indexes, RLS and policies. Source and worker references are static. Unspecified retention windows are marked for review. |
| F — Canonical SQL | Partially completed | Public DDL matched across canonical installation plus catalog seed and ordered migration replay. Both include the production pg_cron statements. Their execution remains unverified. |
| G — Frontend integration | Partially completed | Live browser tests cover login, dashboard, prospects, leads, intelligence, contacts, outreach list, plans, recommendations, pipeline, reports, settings and session transitions. Exhaustive per-page error/retry and interactive PDF export coverage remains open. |
| H — Consolidation | Passed | Merged 23 baseline-matched files and eight new files individually, then applied scoped corrections in the official root. Recovery trees, Git metadata and environment files retained. |
| I — Validation | Partially completed | Backend 30/30, Admin 38/38, four Founder scripts, both builds, three SQL fixtures on each installation path, two-Founder PostgREST/Express and browser isolation passed. pg_cron retention execution remains blocked. |
| J — Documentation and handoff | Passed | Phase report, architecture, contract guide, physical catalog, relationship inventory, setup, rollback, proposed cleanup and source package prepared. |

## Final runs

- The backend suite passed 30 tests with zero failures and zero skips. Full output is in validation-evidence/backend-tests.txt.
- The standalone Admin suite passed 38 tests in three files. Admin and Founder production builds succeeded. Vite reported bundles larger than 500 kB.
- corrections.mjs, followup-regression.mjs, mock-smoke.mjs and profile-regression.mjs all exited successfully. The report script exercises pagination and PDF generation logic.
- Fresh installation and ordered upgrade produced matching public schema dumps. Both included four reference plans and returned readiness version 10. Each ran founder-profile.sql, founder-reads.sql and founder-isolation-usage.sql. Tests covered atomic profile changes, document identity and removal, event periods, distinct draft counts, metering, mismatched child ownership, invoker grants and RLS. A transaction-local SELECT grant to anon confirmed that RLS continued to hide prospect rows. The test transaction rolled back.
- Representative query plans in validation-evidence/founder-query-plans.txt used 2,000 synthetic prospects. The bounded high-priority list used a top-N sort. One observed timing on synthetic data does not establish production capacity.
- Two Founders registered, signed in, saved profiles, created and approved ICPs, edited drafts, and retrieved documents through local endpoints. Cross-tenant UUID reads, updates, legacy reference resolution, attachment reads and draft reads were denied. List filters and priority validation, monthly report availability and profile projections were exercised. Invalid or empty booking URLs were rejected under the existing mandatory HTTPS rule.
- Chrome recorded 96 completed requests including 20 preflights. There were four PATCH requests to settings, zero workspace requests, and three expected unauthorized identity reads during signed-out or expired-session transitions. The remaining requests returned 200 or 204. Repeated booking edits survived reload. Browser tests switched accounts with a prior response delayed and observed only the active founder's company. See validation-evidence/browser-network.json for paths, status, methods and transfer sizes. The test harness temporarily increases the general request budget for repeated navigation, preserving the separate authentication-attempt limit.
- The project validator accepted 67 OpenAPI paths. Independent openapi-spec-validator validation of backend/docs/openapi.json also passed. Backend tests verified the route/method inventory against the live Express router. The exported schema is backend/docs/openapi.json.
- The official workspace and existing backup were rechecked on resume. DEVELOPMENT_STATUS.md previously recorded only Phase A. The newer evidence showed a completed browser run. Later changes touched reads.js and the Dashboard, Prospects, Reports and Next Best Action pages. The intended transaction-local RLS test was missing. It is now in the final fixture.

## Reproduction and outstanding checks

From the official project root, install the backend and Admin dependencies with their lockfiles. Install Founder dependencies using its package.json. Run the commands listed in the project package scripts. For the Windows integration harness set POSTGREST_BIN to a checksum-verified PostgREST executable and run python -X utf8 backend/tests/validate-founder-windows.py. It requires PostgreSQL binaries on PATH, Chrome, websocket-client and loopback connectivity. It creates a fresh temporary cluster, runs tests with synthetic credentials, then stops its services. The Windows harness explicitly strips only pg_cron installation and scheduling from the local replay. The canonical and migration SQL retain both statements.

For release, run both installation paths with pg_cron loaded and verify the hunter-retention job executes against expired and current synthetic records. Reconcile the intended upgrade with the target environment's migration ledger using authorized read-only evidence. An exhaustive per-page interaction matrix, including failure/retry and a downloaded live PDF, has not been recorded. The final archive represents the locally tested source checkpoint.

## Distribution contents

The ZIP includes the four source applications, migration history, canonical schema and seed, API specification, documentation, regression fixtures and reviewed evidence. Packaging omits local environment files, dependencies, build outputs, recovery directories, backend/temp and the legacy plaintext Admin seed example. The distributed backend environment template has blank secret values. Credential examples in setup and demo documentation are redacted in the distribution. The local originals remain in place. Synthetic test inputs remain available to the regression suites.
