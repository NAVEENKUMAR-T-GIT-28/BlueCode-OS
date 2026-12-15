# Phase 11 Founder integration

## Historical Phase 11A/B mounting checkpoint
Main archive commit 8bb5bc3fc438e4c9b4ef6955270ada739537cc04; frontend archive commit 1233f804d718337feb3e31b71469c2442c277013. No backend changes. No live calls.

## Initial endpoint inventory (relative to /api)
This inventory lists the original integration surface. Restricted mode exposes only the subset described below. Actual registration is in backend/src/bootstrap/modules.js.

| Page | Endpoints |
|---|---|
| Login / onboarding | auth/login, auth/register, auth/me, auth/refresh, auth/logout, startup, onboarding/complete, onboarding/dismiss-trial |
| Dashboard / next best action | dashboard (founder/actions views), subscriptions/current |
| ICP builder / review | icp, icp/approve, icp/profiles, icp/profiles/{id}, icp/profiles/{id}/approve |
| Prospects | prospects, prospects/discover, prospects/discovery-jobs/{id}, prospects/discovery-jobs/{id}/cancel, prospects/{id}/intelligence, prospects/{id}/company-evidence, prospects/{id}/re-evaluate |
| Leads / decision makers | leads, leads/{id}, decision-makers, decision-makers/{id}, prospects/{id}/decision-makers |
| Outreach | outreach, outreach/{id}, outreach/generate, outreach/revisions, outreach/messages/{id}/sync, mail/auth/status, mail/auth/connect, mail/auth/disconnect |
| Follow-ups | follow-ups, follow-ups/{id}, follow-ups/automation/status |
| Pipeline / reports | pipeline, reports |
| Plans / settings | subscriptions/current, subscriptions/plans, subscriptions/history, subscriptions/usage, subscriptions/claim-trial, subscriptions/cancel, settings, ready |

## Phase 11E–G local acceptance, 2026-12-15

Local integration passed against main at `13172c363216caaa621424817cef49f026757289` plus the uncommitted inventory below. Production cutover remains unauthorized. The earlier mounting section is historical.

### Run from the repository root

Use Docker Desktop's local Linux engine, existing images `postgres:17` and `postgrest/postgrest:v12.2.12`, installed dependencies and Chrome under Program Files. Use synthetic accounts only. The browser runner requires a Next directory without development environment files.

```powershell
node next-frontend/scripts/restricted-preflight.mjs
node backend/scripts/restricted-launch.mjs
node backend/scripts/restricted-browser.mjs
```

Each command must exit 0 before continuing. Preflight inspects images and checks fixed ports without starting services. The two exercises each create and retire their own stack. The browser exercise seeds two workspaces only after verifying ownership of the new PostgreSQL container and its internal network. Temporary passwords stay inside the run. The harness starts Next in development with the same Turbopack and dev-server mode as the installed CLI. Its use of the Next internal server entry point must be rechecked on Next upgrades.

The default application remains passive. The harness explicitly sets `NEXT_PUBLIC_BLUECODE_RESTRICTED=1` only for its development child on http://127.0.0.1:5172 with http://127.0.0.1:4000/api. Restricted and fixture activation together are rejected. Production rejects restricted activation. The separate synthetic HTTP server uses 4199. Run `next-frontend/api-fixture/Start-Fixture.ps1` independently for the fixture UI. Keep 5173 and 5174 assigned to the original Founder and Admin applications.

### Runtime boundary and evidence

Docker Desktop accepted the loopback binding request on an internal-only network but reported an empty runtime binding for 3000/tcp. PostgreSQL saw REST sessions while Windows returned ECONNREFUSED. The supplied ingress patch was absent, so the provisioner implements this directly. PostgreSQL remains internal and unpublished. Only PostgREST joins the additional ingress bridge. It listens on 3000 inside its container and the provisioner verifies the host mapping is exactly 127.0.0.1:54042. The authenticated schema RPC returned 46 and the numerical catalog check covered four plans.

The existing backend supports 5172. No production backend, SQL, catalog, original Founder, Admin or root docs changes were needed. The outer Express gate permits specific reads and only login, refresh and logout writes. Session and audit writes occur in the disposable database. Registration, discovery, provider callbacks, tracking, delivery and payment operations remain blocked. The child uses disposable keys, an allowlisted environment, no worker bootstrap and a fetch wrapper restricted to the local REST API with redirects denied. The browser harness blocks unexpected destinations. Neither the fetch wrapper nor the ingress bridge provides OS-level network isolation. The bridge permits egress.

Mounted Chrome verified unauthenticated protection, invalid login, credentialed login, HttpOnly cookie scope, restoration by refresh after removing the access cookie, loss of both cookies, logout, completed onboarding redirect and switching owners. Dashboard displayed 1 total, 1 high fit, 1 qualified and 0 due. The approved profile and a draft rendered with editing and approval disabled. The run read prospects, qualification history, leads, scoped contacts, an outreach revision, replied follow-up history, pipeline, locked reports, trial and settings. The actions view recommended reviewing positive replies. The second owner received 404 for the first owner's scoped contact link. No cross-owner content, hydration mismatch or off-origin browser requests were observed.

The isolated HTTP fixtures exercise initial startup, ICP revision approval, trial dismissal and capacity, contact selection, aggregate consistency, settings, revision conflicts, outreach, follow-up and cancellation. This evidence covers synthetic changes only. The real restricted stack exercised authenticated reads and session operations. It did not exercise live business mutations, provider delivery, completed paid reporting, production identity settings or payment integration.

### Verification results

All final commands below exited 0. Counts overlap. Backend tests used test-only configuration with database integration disabled.

| Directory | Command | Result |
|---|---|---|
| Repository | Three runtime commands above | Preflight, smoke and mounted browser passed |
| Repository | `node --test backend/tests/restricted-api-policy.test.js backend/tests/restricted-db.test.js backend/tests/restricted-launch.test.js` | 14 passed |
| backend | `npm run check` | 169 JavaScript syntax checks and app import passed |
| backend | `npm run openapi:validate` | Structural validation passed |
| backend | `node --test tests/ai-runtime-*.test.js` | 108 passed |
| backend | `node --test tests/*.test.js` | 320 passed, 0 failed, 1 skipped out of 321. The tenant repository integration check requires an external DB fixture. |
| next-frontend | `node --test --test-concurrency=1 tests/*.test.js` | 223 passed |
| next-frontend | `node --test --test-concurrency=1 tests/restricted-*.test.js tests/endpoint-policy.test.js tests/route-gate.test.js tests/session-cache.test.js tests/session-lifecycle.test.js tests/execution-mode.test.js` | 27 passed |
| next-frontend | `npm run build` and `node scripts/verify-release.mjs` | 27 pages generated and 25 routes verified |
| next-frontend | `npm audit` | 0 known vulnerabilities |

Initial failures included a missing development manifest under the direct server entry point, a stale keep-alive socket across fixture server restarts, Windows listener PID visibility in the sandbox and registry DNS restrictions. The harness now sets the development server flag. The new fixture tests close sockets between cases. The PID test and audit succeeded with host access. Cleanup found no owner-labelled networks or containers, no temporary Chrome profiles and no listeners on 4000, 5172, 4199 or 54042. The previously stopped Founder PostgreSQL container remained stopped, the original REST container was absent on inspection and seven Langfuse containers remained running.

### Complete uncommitted Phase 11 inventory

Includes pre-existing work, the Next-generated AGENTS.md and this file. M denotes tracked modifications and ?? denotes untracked additions. No files staged.

```text
 M next-frontend/docs/PHASE11.md
 M next-frontend/mock-preview/AuthProvider.jsx
 M next-frontend/mock-preview/Start-MockPreview.ps1
 M next-frontend/next.config.mjs
 M next-frontend/package-lock.json
 M next-frontend/package.json
 M next-frontend/src/app/(founder)/layout.js
 M next-frontend/src/app/(public)/layout.js
 M next-frontend/src/app/layout.js
 M next-frontend/src/components/founder-shell.css
 M next-frontend/src/components/founder-shell.jsx
 M next-frontend/src/features/analytics/FounderList.jsx
 M next-frontend/src/features/analytics/Pipeline.jsx
 M next-frontend/src/features/analytics/Reports.jsx
 M next-frontend/src/features/analytics/pipelineView.js
 M next-frontend/src/features/analytics/reportView.js
 M next-frontend/src/features/auth/AuthProvider.jsx
 M next-frontend/src/features/auth/Login.jsx
 M next-frontend/src/features/auth/route-policy.js
 M next-frontend/src/features/dashboard/Dashboard.jsx
 M next-frontend/src/features/dashboard/NextBestAction.jsx
 M next-frontend/src/features/dashboard/dashboardView.js
 M next-frontend/src/features/discovery/Discovery.jsx
 M next-frontend/src/features/discovery/discovery-api.js
 M next-frontend/src/features/follow-ups/FollowUps.jsx
 M next-frontend/src/features/icp/ICPBuilder.jsx
 M next-frontend/src/features/icp/ICPReview.jsx
 M next-frontend/src/features/icp/PassiveICP.jsx
 M next-frontend/src/features/onboarding/BookingSetup.jsx
 M next-frontend/src/features/onboarding/StartupSetup.jsx
 M next-frontend/src/features/onboarding/startup-api.js
 M next-frontend/src/features/outreach/Outreach.jsx
 M next-frontend/src/features/settings/SettingsPage.jsx
 M next-frontend/src/features/subscriptions/PlansPricing.jsx
 M next-frontend/src/shared/api/integration.js
 M next-frontend/src/shared/hooks/useFounderRead.js
 M next-frontend/tests/dashboard.test.js
 M next-frontend/tests/followups.test.js
 M next-frontend/tests/settings.test.js
?? backend/scripts/restricted-api-policy.mjs
?? backend/scripts/restricted-api.mjs
?? backend/scripts/restricted-browser.mjs
?? backend/scripts/restricted-db.mjs
?? backend/scripts/restricted-fixtures.mjs
?? backend/scripts/restricted-launch.mjs
?? backend/tests/restricted-api-policy.test.js
?? backend/tests/restricted-db.test.js
?? backend/tests/restricted-launch.test.js
?? next-frontend/AGENTS.md
?? next-frontend/api-fixture/Start-Fixture.ps1
?? next-frontend/api-fixture/engagement.mjs
?? next-frontend/api-fixture/lifecycle.mjs
?? next-frontend/api-fixture/pages.mjs
?? next-frontend/api-fixture/server.mjs
?? next-frontend/mock-preview/RouteGate.jsx
?? next-frontend/scripts/restricted-preflight.mjs
?? next-frontend/src/config/execution-mode.js
?? next-frontend/src/config/fixture-browser.js
?? next-frontend/src/config/restricted-browser.js
?? next-frontend/src/features/auth/RouteGate.jsx
?? next-frontend/src/features/auth/registration.js
?? next-frontend/src/features/auth/session-lifecycle.js
?? next-frontend/src/features/auth/sign-in.js
?? next-frontend/src/features/discovery/read-state.mjs
?? next-frontend/src/features/follow-ups/mutation-policy.mjs
?? next-frontend/src/features/follow-ups/read-state.mjs
?? next-frontend/src/features/outreach/read-state.mjs
?? next-frontend/src/features/outreach/revision-policy.mjs
?? next-frontend/src/features/settings/mutation-policy.mjs
?? next-frontend/src/features/subscriptions/cancellation.mjs
?? next-frontend/src/shared/api/endpoint-policy.js
?? next-frontend/src/shared/query/SessionQueryProvider.jsx
?? next-frontend/src/shared/query/invalidation.js
?? next-frontend/src/shared/query/read-policy.js
?? next-frontend/src/shared/query/session-cache.js
?? next-frontend/tests/analytics-integration.test.js
?? next-frontend/tests/api-fixture.test.js
?? next-frontend/tests/auth-provider.test.js
?? next-frontend/tests/d1-hardening.test.js
?? next-frontend/tests/dashboard-integration.test.js
?? next-frontend/tests/discovery-integration.test.js
?? next-frontend/tests/discovery-mutations.test.js
?? next-frontend/tests/endpoint-policy.test.js
?? next-frontend/tests/execution-mode.test.js
?? next-frontend/tests/fixture-engagement-http.test.js
?? next-frontend/tests/fixture-lifecycle-http.test.js
?? next-frontend/tests/fixture-pages.test.js
?? next-frontend/tests/fixture-settings-http.test.js
?? next-frontend/tests/fixture-workspace-http.test.js
?? next-frontend/tests/followup-mutations.test.js
?? next-frontend/tests/followup-reads.test.js
?? next-frontend/tests/icp-integration.test.js
?? next-frontend/tests/icp-mutations.test.js
?? next-frontend/tests/invalidation.test.js
?? next-frontend/tests/logout-controls.test.js
?? next-frontend/tests/onboarding-completion.test.js
?? next-frontend/tests/outreach-reads.test.js
?? next-frontend/tests/outreach-revisions.test.js
?? next-frontend/tests/pipeline-integration.test.js
?? next-frontend/tests/query-runtime.test.js
?? next-frontend/tests/read-policy.test.js
?? next-frontend/tests/registration.test.js
?? next-frontend/tests/report-integration.test.js
?? next-frontend/tests/restricted-browser.test.js
?? next-frontend/tests/restricted-local.test.js
?? next-frontend/tests/restricted-preflight.test.js
?? next-frontend/tests/route-gate.test.js
?? next-frontend/tests/session-cache.test.js
?? next-frontend/tests/session-lifecycle.test.js
?? next-frontend/tests/settings-integration.test.js
?? next-frontend/tests/sign-in.test.js
?? next-frontend/tests/startup-integration.test.js
?? next-frontend/tests/subscription-cancellation.test.js
?? next-frontend/tests/trial-integration.test.js
```
