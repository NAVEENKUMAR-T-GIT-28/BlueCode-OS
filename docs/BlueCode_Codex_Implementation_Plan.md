# BlueCode OS — Codex implementation handoff

Historical RC1 record. Paths below describe that checkpoint. For the current layout and archive locations, see [the RC2 cleanup report](CLEANUP_RC2.md).

## 1. Mission and authority

Act as the engineering agent for Naveen, the backend developer. Continue the existing application, not a rewrite. The baseline is `BlueCode-OS-final.zip` (or its extracted repository). The user wants the existing backend migrated to the updated Founder frontend requirements, with page-wise reads and targeted writes instead of global workspace hydration. Preserve stable email, Hunter, follow-up and authentication behavior. This document is a proposed implementation plan, not evidence that changes have already been implemented.

## 2. Repository and architecture

Current reported directories: `admin/`, `backend/`, `new-updated/`, `old-frontend/`. Use `new-updated/` as the Founder UI baseline and `old-frontend/` as the working integration reference. Target active applications: `admin/`, `frontend/`, `backend/`. Do not delete or rename the existing directories until integration is verified and the owner approves. Do not collapse applications into one. Preserve the modular Express backend and Supabase PostgreSQL. Both independent React frontends use the same API server. Suggested local ports: Founder 5173, Admin 5174, API 4000; verify actual configuration.

```mermaid
flowchart TD
 F[Founder React UI] --> A[Express API]
 M[Admin React UI] --> A
 A --> T[Authentication and tenant middleware]
 T --> R[Page-specific read and targeted write routes]
 T --> O[Existing operational modules]
 R --> S[Services and repositories]
 S --> D[(Supabase PostgreSQL)]
 O --> D
 O --> P[Existing Hunter and Gmail providers]
```

Keep routes responsible for HTTP/auth/validation, services for business rules, repositories for database queries. Introduce layers incrementally in touched modules only. Do not restructure stable modules for stylistic reasons.

## 3. Non-negotiable constraints

- Preserve Gmail OAuth, sending, tracking, reply/bounce detection, follow-up worker, sequence deadlines, Hunter discovery and contact refresh, existing Admin APIs, auth middleware and database relationships.
- Do not rewrite working Outreach or Follow-ups pages merely to conform to a new architecture. Inspect their current independent requests and preserve semantics.
- No destructive database changes, resets, migration replay, live provider calls, email sends or production deployment without explicit approval.
- Do not expose credentials, service-role keys, tokens, email bodies or other unnecessary personal data. Use synthetic fixtures in tests.
- Derive tenant identity from authenticated server context; scope every query, join and mutation. Service-role access bypasses RLS, so server checks are mandatory.
- Preserve UI design, workflows, navigation and existing API compatibility during rollout. Do not silently change scoring or status semantics.
- Verify all assumptions in this document against the checked-out source. If a proposed contract conflicts with a stable implementation, report the conflict and choose a compatible adapter or ask the owner before breaking changes.

## 4. Problem and target behavior

Reported current implementation: `new-updated/src/context/PrototypeContext.jsx` initializes with `Promise.all([api('/workspace'), loadProspects()])`; `backend/src/modules/workspace/routes/index.js` returns startup, account, ICP, outreach, activities and documents. `PUT /workspace` persists broad state. This couples pages and retrieves unnecessary records.

Target: opening Dashboard calls only its page endpoint plus minimal session/bootstrap requests. Opening other pages fetches their own data on demand. Shared context retains only session, basic identity and onboarding/navigation state. Page mutations use dedicated endpoints, invalidate only relevant cached data and do not trigger global workspace writes. Keep legacy workspace endpoints for existing consumers until all are migrated and regression tests pass. Prevent stale responses on navigation; handle loading, errors, empty states and retries. Do not fetch all prospects merely to calculate dashboard counts.

`new-updated/vite.config.js` reportedly forces `VITE_USE_MOCK=true`; verify and make mode environment-configurable when integrating. Preserve local mock development mode, but live mode must not silently fall back to fake data. Reuse existing `api.js`. JSON fixtures should match actual response contracts, not become independent sources of business truth.

## 5. Page API mapping (proposed; verify methods and fields)

All paths below are relative to `/api`. Reuse existing endpoints and service logic wherever possible. Use existing response envelopes and backward-compatible additions. Validate inputs with existing Zod conventions.

| Page | Endpoint | Work |
|---|---|---|
| Login/register | POST /auth/login, POST /auth/register | Preserve |
| Startup setup | GET /startup, PATCH /startup | Extend fields and persistence |
| ICP builder | GET /icp, PUT /icp | Reuse |
| ICP review | POST /icp/approve | Reuse |
| Booking setup | PATCH /startup | Reuse booking field |
| Dashboard | GET /dashboard | Extend aggregate read |
| Prospects | GET /prospects | Lightweight filtered paginated list |
| Intelligence | GET /prospects/:id | Full selected prospect only |
| Leads | GET /leads | New filtered projection of prospects |
| Decision makers | GET /decision-makers | New paginated tenant-scoped join |
| Outreach | GET /outreach and existing mutations | Preserve |
| Follow-ups | GET /follow-ups and existing mutations | Preserve |
| Next best action | GET /next-best-action | New deterministic read |
| Pipeline | GET /pipeline | New aggregate read |
| Reports | GET /reports | New bounded report read |
| Settings | GET /settings, PATCH /settings | New targeted profile/preferences operations |
| Plans | GET /plans | New plan projection |
| Documents | GET /documents | New metadata projection |
| Usage | GET /usage | Optimize existing read |
| Gmail callback | Existing Gmail endpoints | Preserve |

### Dashboard

Illustrative response (not an agreed exact schema):
```json
{"account":{"name":"Founder"},"icp":{"name":"Primary ICP","approved":true},"counts":{"total":50,"qualified":25,"hot":10,"high":15,"contacted":12,"followUpsDue":4},"pilotProgress":{"researched":{"current":50,"target":50},"qualified":{"current":25,"target":25},"outreach":{"current":12,"target":15}},"priorityProspects":[],"recentActivities":[],"recommendedSteps":[]}
```
Return at most three priority prospects and four recent activities if confirmed by UI. No full prospect collection, email bodies or documents. Use SQL aggregation and bounded projections. Verify pilot targets against current product rules.

### Startup setup

```json
{"account":{"name":"","email":"","designation":"","mobileNumber":"","contactEmail":""},"startup":{"companyName":"","industry":"","customIndustry":"","companySize":"","country":"","businessAddress":"","website":"","product":"","problemSolved":"","customers":"","geography":"","portfolioUrl":"","portfolioLinkName":""},"documents":[],"setupComplete":false}
```
Login email and contact email are separate. Company size is manual text input; store as TEXT. Verify existing fields, document handling and onboarding completion rules. PATCH only allowed fields; avoid overwriting omitted values. If account and startup updates must be atomic, use a scoped transaction/RPC.

### Prospects and intelligence

`GET /prospects?page=1&limit=25&priority=Hot,High` (verify existing filter syntax).
```json
{"data":[{"id":"prospect-uuid","company":"Example Company","industry":"Technology","location":"India","score":92,"priority":"Hot","status":"Target"}],"pagination":{"page":1,"limit":25,"total":120},"total":120,"page":1,"limit":25}
```
Preserve existing envelope/fields for old clients; add projection or versioned contract if necessary. Stable sorting with ID tie-breaker, bounded page size and matching filtered total. Full intelligence only on `GET /prospects/:id`:
```json
{"prospect":{},"evaluation":{"score":92,"fitReasons":[],"whyNow":""},"signals":{"triggers":[],"buyingSignals":[],"intent":[]},"decisionMakers":[]}
```
Reuse `prospect_signals` and `decision_makers`. Do not fabricate evidence or introduce new AI functionality in this migration.

### Leads

`GET /leads?priority=Hot&page=1&limit=25`
```json
{"summary":{"hot":10,"high":15,"medium":20,"low":5,"unscored":0},"data":[],"pagination":{"page":1,"limit":25,"total":50}}
```
Reuse prospects, not a new leads table. Reported thresholds: Hot 90–100, High 70–89, Medium 50–69, Low 0–49, NULL unscored. Verify generated priority and score constraints before implementing. Define whether summary is tenant-wide or filtered; match UI and document it.

### Decision makers

```json
{"summary":{"total":25,"verified":18,"primaryContacts":15},"data":[{"id":"contact-uuid","prospectId":"prospect-uuid","company":"Example Company","name":"Example Contact","position":"CEO","email":"contact@example.com","verification":"verified","isPrimary":true}],"pagination":{"page":1,"limit":25,"total":25}}
```
Join existing contacts and prospects with tenant predicates. Preserve Hunter contact IDs and refresh behavior. Never return contacts from another tenant.

### Pipeline

```json
{"summary":{"totalProspects":100,"qualified":50,"contacted":30,"interested":10,"meetingsBooked":5},"stages":[],"priorityDistribution":[],"conversionRates":{},"pilotProgress":{}}
```
Use database aggregation; document stage definitions, denominators, zero handling and deduplication. Do not invent meeting status if not persisted.

### Next best action

```json
{"summary":{"pendingApprovals":3,"priorityProspects":5,"followUpsDue":2},"recommendedActions":[],"bookingConfigured":true}
```
Use deterministic existing business rules. No new AI dependency.

### Reports

`GET /reports?type=pilot&period=30`
```json
{"reportType":"pilot","period":{"from":null,"to":null},"eligibility":{"pilotReportReady":false,"monthlyReportReady":false},"startup":{},"icp":{},"summary":{},"pipeline":[],"outreachPerformance":{},"usage":{}}
```
Validate date ranges and report types. Preserve existing frontend PDF export. Eligibility must come from authoritative subscription/billing state, not client-editable trial flags. If billing data is unavailable, explicitly report limitation; do not fabricate eligibility.

### Settings

```json
{"account":{},"startup":{},"bookingUrl":"","notificationPreferences":{"campaignCompletion":true,"subscriptionReminders":true},"subscription":{}}
```
Allowlist editable fields. Subscription and usage are read-only here. Account deletion/deactivation require separate authorized lifecycle operations and are out of scope for this migration.

## 6. Database schema and migration strategy

Use existing normalized schema. No new tables for Dashboard, Leads, Pipeline or Reports. The prior review reported these 31 tables; confirm against actual migrations and live schema before relying on the inventory:

- Identity: users, startups, documents, legal_acceptances.
- Billing/usage: plans, subscriptions, usage_events.
- Intelligence: icps, prospects, prospect_signals, decision_makers.
- Outreach: outreach, outreach_replies, follow_ups, followup_sequences, email_events.
- Mail: mailbox_connections, mail_messages, mail_observations.
- Hunter: hunter_allowances, hunter_requests, hunter_suppressions.
- Campaigns: campaign_templates, campaign_deliveries, campaign_senders.
- Admin/monitoring: admin_users, admin_sessions, admin_audit_events, admin_mock_datasets, activities, audit_events.

Relationships: startups own users, ICPs, subscriptions and prospects; prospects link to ICPs, signals, contacts and outreach; outreach links to replies and follow-ups; plans define subscriptions. Preserve existing foreign keys, RLS, constraints, functions and worker dependencies; inspect exact cardinalities and FK columns in source.

Reported original migrations (preserve unchanged):
```
0014_workspace.sql
0015_admin_and_campaigns.sql
0016_gmail_and_access.sql
0017_followup_sequences.sql
0018_followup_deadlines.sql
0019_hunter_contact_refresh.sql
```
Proposed next migration: `0020_page_reads.sql`, only if the actual migration ledger confirms the number is free. Earlier shared DB reports suggested version 13 while this backend expects version 10; this is not verified for Naveen's current database. Never downgrade or replay blindly. Coordinate schema-version RPC and backend release after validation.

Proposed additive fields (verify existence and naming first):

| Table | Columns |
|---|---|
| users | designation TEXT, mobile_number TEXT, contact_email TEXT, notification_preferences JSONB |
| startups | industry TEXT, custom_industry TEXT, company_size TEXT, country TEXT, business_address TEXT, website TEXT, problem_solved TEXT, portfolio_url TEXT, portfolio_link_name TEXT |

Backfill from existing `startups.ui.profile` where appropriate after inspecting actual JSON keys and types. Preserve original JSON and existing non-null values. Do not fabricate missing historical data. During compatibility window ensure old and new writes cannot diverge (shared service or explicitly documented dual-write strategy). Validate notification preference defaults and permitted keys.

Proposed indexes, subject to existing indexes and EXPLAIN results:
- prospects(startup_id, icp_fit_score, id)
- subscriptions(startup_id, created_at, id)
- usage_events(startup_id, created_at)
- icps(startup_id, created_at, id)

Preserve existing outreach/follow-up/contact/activity indexes. Avoid redundant indexes. Consider deployment lock duration for large tables.

Example aggregation (adapt to actual source/null semantics and verified mock-record policy):
```sql
SELECT count(*) AS total,
       count(*) FILTER (WHERE icp_fit_score >= 70) AS qualified,
       count(*) FILTER (WHERE icp_fit_score >= 90) AS hot,
       count(*) FILTER (WHERE icp_fit_score BETWEEN 70 AND 89) AS high,
       count(*) FILTER (WHERE icp_fit_score BETWEEN 50 AND 69) AS medium,
       count(*) FILTER (WHERE icp_fit_score BETWEEN 0 AND 49) AS low,
       count(*) FILTER (WHERE icp_fit_score IS NULL) AS unscored
FROM prospects
WHERE startup_id = $1
  AND (source IS NULL OR source NOT ILIKE 'Illustrative mock record%');
```
Prior proposed migration includes `page_prospect_counts()`. Inspect its implementation, grants, security mode, tenant parameter and search_path before use. Prefer security invoker and restrict execution appropriately; do not expose a cross-tenant RPC to public clients. Use parameterized queries/Supabase filters, explicit selected columns and SQL aggregation instead of unbounded `select('*')`.

Existing proposed deliverables, if available alongside repo: `BlueCode_Page_API_Migration_Pack.zip`, `BlueCode_Proposed_Final_Schema.sql`. These are draft SQL, not executed or verified. Inspect before reuse; reconcile against actual ledger. The combined schema is for a fresh disposable database only, never an existing database. Produce an updated canonical schema and migration after validating on disposable PostgreSQL/Supabase. Include all existing functions, policies, indexes and constraints, not just new columns.

## 7. Implementation sequence and gates

- [ ] Inventory repo, read package scripts, migration ledger assumptions, frontend routes, API clients and all workspace consumers. Record git status; preserve user changes. Run baseline tests/builds if dependencies available. Report pre-existing failures.
- [ ] Produce exact page-to-endpoint-to-field-to-table matrix from actual UI, including writes and loading states. Identify compatibility conflicts and missing fields. Update OpenAPI and fixtures with each contract.
- [ ] Draft additive SQL migration, schema documentation, backfill and verification queries. Test on disposable DB. Obtain approval before applying to shared DB; verify backup and ledger first.
- [ ] Implement startup/settings targeted reads/writes and profile persistence; retain legacy compatibility.
- [ ] Implement Dashboard aggregate read, bounded priority/activity lists.
- [ ] Optimize prospects list and individual intelligence detail; preserve discovery and contact refresh.
- [ ] Implement Leads and Decision Makers read endpoints using existing tables.
- [ ] Implement Pipeline and Reports aggregates; preserve PDF export.
- [ ] Implement Next Best Action, Plans, Documents and usage projection as needed.
- [ ] Integrate updated Founder frontend incrementally, page by page. Remove forced mock configuration, stop global workspace hydration and broad autosaves only when replacement operations are verified.
- [ ] Run regression tests for email, Gmail, Hunter, follow-up worker, authentication and Admin. Do not send actual emails or call paid providers in automated tests.
- [ ] Confirm no remaining workspace consumers in the new frontend; retain legacy route until explicit retirement approval. Consolidate active folder naming only with approval.

## 8. Acceptance criteria and testing

For each migrated page: correct JSON shape, no unrelated data, valid empty/loading/error states, bounded response, correct pagination/filtering, stable sorting, tenant isolation, unauthorized/forbidden responses, input validation and targeted mutation behavior. Add tests for cross-tenant IDs, malformed inputs, null values, empty datasets, zero denominators, repeated saves and concurrent updates. Check SQL aggregate correctness against known fixtures. Verify old client compatibility. Use mock provider clients for operational regression tests. Run existing backend test command and frontend build/test scripts as discovered in package.json; do not assume all packages use the same runner. Report exact commands, pass/fail counts and skipped checks. Verify network requests in browser: Dashboard must not request `/workspace` or the full prospects list; other pages fetch only their needed data. No silent fallback to demo data in live mode.

## 9. Deliverables and working protocol for Codex

First inspect and present a concise implementation plan and any blockers. Then implement in small reviewable batches, preserving existing behavior. Do not make unrelated edits. For each batch report changed files, contract changes, migration impact, tests and remaining risks. Stop for approval before destructive changes, shared database writes, provider side effects or architectural deviations.

Final deliverables: updated source, additive migration(s), canonical final schema SQL, schema/ER documentation, page API mapping and OpenAPI, JSON fixtures, migration/backfill/rollback guidance, test results and setup instructions. Rollback should favor reverting application code while leaving compatible additive columns in place; never drop populated columns automatically. Do not claim production readiness without live verification.

Out of scope for this phase: rewriting Admin UI/auth, PayU billing implementation, new SES delivery system, new BM25/AI research engine, account lifecycle and production deployment. Preserve existing implementations and track these separately. The standalone Admin has reported demo authentication and missing campaign/legal APIs; these are later work, not permission to change stable backend modules now.

## 10. Known limitations of this handoff

This document consolidates the preceding architecture discussion. Endpoint names, table inventory, field names, thresholds and migration version are proposals or previously reported source findings, not a fresh audit. No application code or database was changed while creating this Markdown handoff. SQL execution, actual schema ledger, provider behavior and end-to-end tests remain unverified. Codex must reconcile this plan with the actual repository and report discrepancies rather than blindly implement examples.
