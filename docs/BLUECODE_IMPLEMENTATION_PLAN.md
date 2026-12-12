# BlueCode OS — Master implementation plan

Updated: 2026-12-12 | Branch: main | Status: Phase 01 in progress

## Authority and execution rules

Read `docs/architecture/HLD.md` and the relevant `docs/architecture/lld/BC-*.md` in full before implementing each phase. These are the requirements; existing code is reusable reference, not a compatibility contract. User-approved changes supersede earlier design decisions. Record conflicts and unresolved decisions here rather than inventing requirements. No legacy customer data or migration chain is required. Preserve useful code, not obsolete behavior. Admin development is on hold; preserve necessary isolation and existing contracts where practical.

Work directly in `C:\Users\navee\Downloads\Bluecode-OS` using a coding agent with repository access. Inspect Git status before edits; preserve unrelated user changes. Implement, run tests, update this file with evidence, review diff, then commit and tag. Do not push, access hosted databases, send live email or invoke paid providers without authorization. Use disposable databases and test doubles; no mock production data. Never commit secrets. Do not mark a phase complete on static inspection alone. Intermediate phases may break legacy application contracts; record those breaks and their owning phase. No need for approval between routine tasks within an authorized phase; stop for material unresolved product decisions or unsafe operations.

## Current checkpoint

- [x] BASE-00: commit `a0eb5b2`, tag `checkpoint/baseline-00`.
- [x] DB-01 assessment: commit `654da0f`, tag `checkpoint/db-01`.
- [x] DB-02–05 patch applied locally: 1 added, 2 replaced, 0 skipped (user terminal evidence).
- [ ] Commit applied database foundation; verify diff and status first.
- [ ] Finish Phase 01; schema v14 is structural only, not runtime validated.

Reference evidence: `docs/refactor/DB-01_SCHEMA_ASSESSMENT.md`, `DB-01_DEPENDENCY_INDEX.csv`, `DB-FINAL.md` in the same directory. Canonical installation: `backend/supabase/01_schema.sql`, `02_seed.sql`, `README.md`. Prior patch added eight tables: founder_sessions, auth_challenges, discovery_jobs, prospect_icps, prospect_evaluations, outreach_batches, outreach_draft_revisions, outreach_restrictions. Reinspect actual working tree before relying on these descriptions.

## Roadmap

| Phase | Scope | Status | Completion tag |
|---|---|---|---|
| 00 | Baseline | Complete | checkpoint/baseline-00 |
| 01 | Database foundation | In progress | checkpoint/db-final |
| 02 | Backend core | Pending | checkpoint/backend-core |
| 03 | BC-01 identity/onboarding | Pending | checkpoint/bc-01 |
| 04 | BC-07 subscriptions | Pending | checkpoint/bc-07 |
| 05 | BC-03 AI engine | Pending | checkpoint/bc-03 |
| 06 | BC-02 discovery | Pending | checkpoint/bc-02 |
| 07 | BC-04 outreach | Pending | checkpoint/bc-04 |
| 08 | BC-05 follow-ups/replies | Pending | checkpoint/bc-05 |
| 09 | BC-06 tracking/analytics | Pending | checkpoint/bc-06 |
| 10 | Founder integration | Pending | checkpoint/founder-final |
| 11 | Admin | Hold | Not assigned |

## Phase 01 — Finish database foundation (active)

Implement DB-02–05 remaining tasks in one phase, not more assessment-only packages.

- [ ] Inspect actual schema v14, seed, all seven LLDs, backend DB call sites, SQL tests and legacy upgrade dependencies. Map every changed contract to its consumer phase.
- [ ] Identity: atomic registration with four legal acceptances, no automatic trial; secure hashed session/recovery credentials, expiry/revocation, one Founder per workspace; persisted onboarding; initial ICP allowed before trial; multi-ICP capacity and revision-safe approval; booking URL prerequisites.
- [ ] Entitlements: atomic once-only 15-day trial claim, no overlapping active entitlements, explicit period boundaries and history, cancellation and expiration rules; no paid activation without verified payment. Keep PayU disabled. Preserve four reference plans.
- [ ] Accounting: transactional reserve/settle/release/reconcile with unique operation keys, concurrent cap enforcement, distinct unknown vs zero cost, unique monthly company consumption, category and total send limits, capacity separate from consumption; retain historical data.
- [ ] Discovery and AI: durable job state, normalized workspace domain uniqueness, ICP associations and snapshots, tenant-safe contacts (max three per company in workflow), versioned fit evaluations, nullable deferred intelligence fields, provider operation accounting.
- [ ] Outreach: immutable approved revision and accepted message content, exact recipient/content approval, durable batches and sequential workspace dispatch, historical mailbox identity, permanent workspace/domain restriction surviving rediscovery/deletion, reservation and uncertain-send reconciliation.
- [ ] Follow-ups: initial acceptance starts one sequence, first and second manual generation/approval/send, deadlines based on actual acceptance, no automatic generation or send; reply/opt-out/permanent bounce stops sequence; shared message ledger and tracking.
- [ ] Reporting: correct tenant-scoped projections, accepted-message and distinct-company metrics, eligible historical periods, no fabricated booking metrics or unnecessary new analytics tables.
- [ ] Security: composite tenant foreign keys, state/uniqueness/check constraints, indexes, RLS and least privilege, explicit function grants/search paths, retention that preserves necessary restriction/accounting history. Test cross-tenant rejection and concurrency.
- [ ] Consolidate canonical SQL and reference seeds; retire obsolete upgrade scripts only after checking dependencies and updating instructions/tests. No new migration files. Keep old history in Git.
- [ ] Run fresh installation in disposable PostgreSQL/Supabase with required extensions/roles; run seed twice, verify four plans and no customer data, run updated SQL contract tests, verify permissions and constraints. Test duplicate claims, concurrent allowance reservations, stale approvals, duplicate outreach, follow-up stops, historical reads. Record exact commands and outcomes. If unavailable, leave runtime gate open.

Exit: canonical schema installs cleanly; SQL invariants pass; no unresolved schema defects; backend contract changes documented for later phases. Commit `feat(db): finalize canonical database foundation`; tag `checkpoint/db-final` only after gate passes.

### Reference plans (Trial / Starter / Growth / Pro)

Price INR: 0 / 5000 / 10000 / 15000. Trial 15 days; paid monthly. Founder 1 each. ICP 3/1/3/10; prospects 400/200/400/800; qualified and DM searches each 200/100/200/400; initial, first and second follow-up each 200/100/200/400; total email 600/300/600/1200; internal cost cap INR 2000/1000/2000/5000. Cost and token metrics Admin-only. Verify against LLD and seed.

## Phase 02 — Backend core

- [ ] Reuse Express modular monolith, Supabase access, request context, error handling, validation, logging, configuration and provider adapters. Align readiness/schema version, route registration, API contracts/OpenAPI, tenant context and shared transaction services. Separate Founder and Admin auth boundaries. Remove obsolete production mock/global workspace paths when their replacements exist.
- [ ] Establish shared entitlement, accounting, job and delivery interfaces without duplicate implementations. Update environment examples, never actual secrets.
- [ ] Gate: import/check/tests/OpenAPI validation; no provider calls at startup; consistent errors and tenant isolation. Commit/tag backend-core.

## Phase 03 — BC-01 Identity and onboarding

- [ ] Registration/legal evidence, HttpOnly cookie access/refresh sessions, rotation/revocation, CSRF/CORS, rate limits, password reset via Nodemailer OTP to registered email (not Gmail outreach). No localStorage auth tokens.
- [ ] Founder/company profile, ICP builder/review/approval, Calendly URL, persisted resume and trial offer. Initial setup works without subscription; all pages accessible with empty states; no paid operations. Dedicated outreach email UI-only; portfolio deferred.
- [ ] Integrate existing Founder pages and targeted APIs. Gate: registration atomicity, legal validation, session/logout/reset security, stale ICP review, resume and preclaim empty states.

## Phase 04 — BC-07 Subscription and billing

- [ ] SUB-01–05: explicit trial claim after onboarding or Plans & Billing; centralized entitlements and allowance accounting; monthly resets without deleting history; cancellation/expiry and eligible historical reports; queued work revalidation. No automatic conversion or renewal.
- [ ] Disabled PayU provider interface/config/checkout response; no live payment or fake success. Plan selection not activation. Gate: unclaimed/expired operations blocked, trial cannot be reclaimed, concurrent caps and period boundaries, paid activation disabled.

## Phase 05 — BC-03 AI intelligence

- [ ] Shared provider/observability adapters: Ollama + Langfuse development, OpenAI + LangSmith production; workflow registry, validated structured outputs, versioned prompts, untrusted context, durable operation accounting and trace handling.
- [ ] ICP fit-only development mode, threshold 70 per LLD; distinguish insufficient data, failure and rejection; versioned evaluation, provisional leads. No page-open AI. Defer trigger/buying signal/intent methodologies BC-03.04–06; no invented production qualification.
- [ ] Gate: provider contract tests, malformed output, retries/idempotency, cost unknown vs zero, tenant isolation, no silent fallback. Mark deferred production gate explicitly.

## Phase 06 — BC-02 Prospect discovery

- [ ] DIS-01–10: explicit Discover action, approved ICP, batch 25/50/100 capped by remaining allowance, Hunter filters, durable jobs, normalized domain dedup, ICP association, qualification before DM search, up to three contacts with primary selection.
- [ ] Existing Prospects/Decision Makers pages, targeted paginated reads and job polling, partial success/retry without duplicate consumption. Gate: restart recovery, duplicate domains, caps, failed provider and tenant isolation.

## Phase 07 — BC-04 Personalized outreach

- [ ] OUT-01–14: eligible prospect and selected DM, truthful AI context, reusable templates and generation settings, individual/batch generation max ten, edit/regenerate/review/approve exact revision, explicit send only.
- [ ] One Gmail mailbox per workspace/Founder, secure OAuth/token refresh, sequential persistent delivery, revalidate entitlement/approval/suppression/recipient before dispatch. Permanent one-sequence-per-domain restriction; accepted messages immutable, uncertain delivery reconciled without blind resend. Shared tracking and follow-up initialization.
- [ ] Existing Outreach UI, targeted reads and batch progress. Gate: stale approval, duplicate dispatch, disconnect/reconnect, partial batch, provider acceptance/accounting, tracking and exactly one sequence.

## Phase 08 — BC-05 Follow-up and reply management

- [ ] FUP-01–05: automate scheduling/reply monitoring only. Founder explicitly generates, edits, approves and sends each follow-up using actual prior sent messages. Same original mailbox/recipient/thread, shared delivery/tracking, maximum two follow-ups. Dev delays 60 seconds each including final check; production timing unresolved.
- [ ] Genuine reply of any intent stops sequence before classification; opt-out/permanent bounce stops; distinguish automatic replies; recheck replies before dispatch, block on sync failure; no automatic reply or third follow-up. Existing FollowUps UI. Gate: both manual stages, delayed Founder action, reply races, expiry/disconnect and uncertain sends.

## Phase 09 — BC-06 Tracking and analytics

- [ ] TRK-01–06: existing pixel/link/reply/bounce tracking, dedup observations, safe redirect, no human engagement guarantee. Dashboard unique inventory and actual accepted outreach, pilot targets 50/25/15; Pipeline existing stages and metrics, no inferred meetings from clicks.
- [ ] Pilot/monthly reports and PDF based on actual eligible periods, seven existing sections, historical access, customer allowances only; no new pages/charts or AI recommendations. Gate: period boundaries, dedup, empty/locked states, PDF, tenant isolation and metric consistency.

## Phase 10 — Founder integration and release validation

- [ ] End-to-end registration → onboarding → claim → discovery → fit → DM → draft → approve → Gmail acceptance → manual follow-ups/reply stop → tracking/report. Verify unclaimed/expired, cancellation, two-tenant isolation, restart recovery and all negative paths.
- [ ] Run backend checks/tests/OpenAPI, disposable DB suite, Founder build/tests, Admin regression smoke only; remove remaining conflicting legacy mock production paths and update setup docs. Record provider tests as simulated or explicitly authorized live. No production release until deferred AI/payment decisions and deployment security gates are satisfied as applicable.
- [ ] Commit/tag founder-final for agreed development scope; distinguish development completion from production readiness.

## Phase 11 — Admin (hold)

No feature development until explicitly authorized. Preserve aggregate-only access, separate authentication, no private message/contact/token exposure. Revisit existing 13 pages after Founder completion.

## Open decisions / release blockers

- Production trigger, buying-signal and intent scoring methodology; exact models and provider pricing.
- Paid calendar-month boundary/timezone and downgrade ICP selection; do not silently decide customer billing semantics.
- Production follow-up timing, send rate, retention and provider terms; reply AI classification details.
- SMTP deployment, cookie domains and public HTTPS tracking configuration.
- Live PayU integration and Admin development explicitly deferred.
- Current DB runtime tests not yet executed; existing application contracts may be incompatible with v14 until refactored.

## Maintenance log (append after each implementation session)

| Date | Phase | Change / evidence | Commit / tag | Remaining |
|---|---|---|---|---|
| 2026-12-12 | 00 | User confirmed clean baseline | a0eb5b2 / checkpoint/baseline-00 | None |
| 2026-12-12 | 01 | User confirmed assessment commit | 654da0f / checkpoint/db-01 | SQL implementation |
| 2026-12-12 | 01 | User confirmed consolidated patch applied; no runtime validation | 30777f6 / checkpoint/db-foundation | Finish Phase 01 |

For every session update task checkboxes, changed files, actual commands/results (including failures and skipped tests), decisions, blockers, commit/tag and next task. Keep this file authoritative for progress; do not rewrite LLD requirements to match incomplete code. Update plan before committing; record actual commit hash in the next session or use Git tag as reference to avoid self-referential hashes.


### Fresh initialization update

- Documentation cleanup confirmed: c369c8e, 143 removed, nine retained.
- Schema v15: single transaction, backend-only public schema grants, obsolete dispatch RPCs removed, explicit onboarding completion, provider cron disabled.
- Seed unchanged (four reference plans). SQL execution and workflow acceptance pending. Do not mark Phase 01 complete.
- Next: user runs schema and seed in new Supabase; verify results, then implement backend and remaining workflow invariants.

### Phase 02 core isolation delivery — 2026-12-12

- User confirmed schema installation and commit 3de4ef1 / checkpoint/db-init. Seed verification pending. Docs cleanup commit c369c8e.
- Core bootstrap mounts health/readiness only; legacy modules and workers disabled. Exact CORS origins, browser mutation origin guard, sanitized 5xx, rate limits, active-only OpenAPI. Readiness checks schema 15 and selected reference plan fields.
- Node syntax checks passed for changed JS; three isolated readiness tests passed. Express integration test added but dependencies unavailable in build environment.
- Phase 02 remains open until local smoke tests pass. Cookie sessions, CSRF tokens, tenant context and shared provider/accounting interfaces remain pending in module phases. Old OpenAPI source and legacy tests retained as reference; not active contracts.

### BC-01 Sprint 1 delivery

- Backend bootstrap commit adf9e73; user verified live readiness after seeding.
- Cookie sessions, registration without trial, refresh rotation, logout, legal validation and frontend transport implemented. Exact origin plus required custom CSRF header; same-site deployment required.
- Forgot password, OTP and Nodemailer explicitly deferred. No SQL changes.
- Syntax checks only; live auth and frontend build pending. Onboarding routes remain disabled until Sprint 2.

### BC-01 Sprint 2 initial onboarding delivery

- Sprint 1 commit 7207e5d: registration, session creation, frontend build and four bootstrap tests user verified.
- Mount scoped profile and ICP routes, persist onboarding completion, explicit trial claim and dismissal, placeholder business pages without provider calls.
- Multi-ICP CRUD, full settings cleanup, final session race tests and full UI integration remain open. Password recovery deferred.
- No SQL changes; live validation pending.

### API documentation maintenance — 2026-12-12

- User verified Sprint 2 onboarding and ICP approval; commit 5dc67f4 / checkpoint/bc-01-sprint-2. Trial claim, multi-ICP and session security acceptance still open.
- Restore Scalar /reference and use backend/docs/openapi.json as the single active contract. Update paths, request/response schemas, cookie security and tests in every module patch. Do not advertise deferred routes.
- Run pnpm openapi:validate, node --test tests/openapi.test.js and pnpm check each sprint. Structural tests do not replace runtime contract tests.

### BC-07 Sprint 1 — subscription foundation

- BC-01 Sprint 2 checkpoint 5dc67f4: onboarding and ICP approval verified by Founder.
- Added catalog, effective entitlement read, history, trial cancellation and fail-closed checkout. Restored pricing UI and updated OpenAPI.
- Paid lifecycle, atomic allowances, multi-ICP, popup, usage UI, historical report access and runtime tests remain open. No payment activation.
- Legacy SQL cleanup is a separate explicit backup command after checking references.

- Founder verified active trial, pricing catalog, frontend build, backend smoke and OpenAPI checks; legacy SQL folder removed with backup. Trial card now displays active status and expiry instead of a claim button. UI runtime recheck pending.

### BC07 Sprint 2 — accounting foundation (partial)
- Sprint 1 checkpoint 5474c12: schema 15, four plans, 15-day active trial, zero duplicate trials, readiness and frontend build verified by Founder.
- Schema 16 adds period-attributed reservations, settlement, unknown cost blocking, category and total email caps, customer usage and disabled PayU adapter. Provider callers remain disabled; integration, multi-ICP UI/API, paid calendar boundaries and concurrent database tests remain open.
- Verification tracks: database SQL, backend tests, API contracts, OpenAPI, frontend build and unchanged existing dimensions, security, Git checkpoint and documentation. Record actual results before marking verified.

### BC07 final integration — backend increment
- Checkpoint 489b49b verified by Founder: schema 16 readiness, active trial, zero usage, RLS and usage API.
- Schema 17 adds selected ICP CRUD (no deletion), revision checks, active capacity on creation and serialized trial cancellation.
- Multi-ICP frontend selection, paid calendar cycles, concurrency and provider integration remain open. No frontend changes.

### BC07 multi-ICP frontend
- Baseline 7499d1b; schema 17 unchanged. Existing builder and review support selected profiles and revision-aware writes after onboarding. No CSS or dependency changes. Runtime verification pending.

### BC03 Sprint 1A
- Isolated Ollama runtime configuration and transport; no active routes, no database writes. Legacy engine remains inactive pending replacement and BC07 accounting integration. Workflow schema validation and observability pending.

### BC03 Sprint 1B
- Internal allowlisted workflow registry and versioned readiness prompt, strict input/output validation, shared process-local execution lock and sanitized errors with usage receipts. Only diagnostic workflow enabled; no Founder routes, persistence, or billing dispatch until Sprint 1C. ICP fit workflow deferred to Sprint 2.

### BC03 Sprint 1C.1
Metadata-only Langfuse ingestion integrated with isolated runtime; accounting and live verification pending.

- BC03 1C.1 correction: native OTLP HTTP JSON replaces legacy ingestion for Langfuse v4 events_only. Live delivery verification pending.

### BC03 Sprint 1C.2
- Schema 18 adds atomic BC07 AI reservation and settlement RPCs with metadata-only receipts and actor-bound settlement. Local provider charge zero; unknown tokens remain null. Internal accounting adapter only; Founder dispatch integration and legacy retirement deferred to 1C.3.

### BC03 Sprint 1C.3
- Central engine reserves before business dispatch and settles before returning output; unknown execution is uncertain and never replayed. Registry remains readiness-only until Sprint 2. Legacy engine entry point disabled; dormant callers require migration. Schema 18 unchanged. Live SQL behavior remains to be verified.

### BC03 Sprint 2A
- Development-only ICP fit rubric v1: normalized exact categorical matches, 30/20/20/10/20 weights, threshold 70; missing/unconstrained fields are insufficient, confirmed exclusions short circuit. Size uses canonical bucket labels, not inferred ranges. Contextual workflow validates evidence IDs and output, uses central accounting. No public route or persistence; snapshot mapping, live model evaluation and qualification persistence remain Sprint 2B/integration work.

### BC03 Sprint 2B
- Schema 19 extends existing evaluations; internal begin/finish RPCs bind tenant, approved revision and prospect association. Qualified allowance charged once per prospect lifetime; exact score retained separately from integer projection. No public route. Server snapshot mapping and live SQL verification remain pending.

### BC03 Sprint 3A — partial accounting correction
Schema 20 retains completed fit scores and separate qualification blocked reasons. Cross-cycle reuse fails closed pending policy. Snapshot integration and live acceptance remain pending.

### BC03 Sprint 3A.2 — persisted snapshot reservation (schema 21)
Atomic tenant-scoped snapshot and approved revision selection; same prospect/ICP/revision/rubric/prompt/mode duplicate requests rejected under workspace lock. No caller snapshot or revision. Unknown company type and unmapped free-text exclusions fail closed; explicit reevaluation policy, live database concurrency and acceptance remain pending.
