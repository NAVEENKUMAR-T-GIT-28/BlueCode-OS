# Phase 11A/B — passive mounting checkpoint
Main archive commit 8bb5bc3fc438e4c9b4ef6955270ada739537cc04; frontend archive commit 1233f804d718337feb3e31b71469c2442c277013. No backend changes. No live calls.

## Initial endpoint inventory (relative to /api)
Paths below are present in the current OpenAPI inventory; payload and response certification remains pending. Actual registration is in backend/src/bootstrap/modules.js.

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

## Confirmed blockers
- backend/src/config/env.js development CORS permits only loopback ports 5173 and 4000. backend/src/core/middleware/originGuard.js rejects unlisted origins and mutations without Origin. Direct browser integration on 5172 cannot work without narrow compatibility support. Do not spoof Origin. Evaluate explicit 5172 allowlist change separately.
- Static export does not support runtime rewrites. Mock uses a temporary dev-only rewrite to 4199. Production proxy choice is pending.
- API client, read hook and authentication provider are passive stubs. Keep locked until Phase 11C; no automatic live fallback.
- Gmail callback remains 5173. No provider operations authorized.

## Local commands
From next-frontend: npm ci; npm test; npm run build; node scripts/verify-release.mjs. npm run dev uses 5172. For synthetic preview run mock-preview/Start-MockPreview.ps1; it copies mounted source into a temporary directory and runs only loopback 4199 and 5172. Stop with Ctrl+C. Do not enter real credentials. Mock launcher has not been executed on Windows in this environment.
