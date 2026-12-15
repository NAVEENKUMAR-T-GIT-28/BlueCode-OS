# BlueCode OS — Development history

Updated: 2026-12-13 | Evidence baseline: 6ad0f8a | Hosted schema: 39 (owner-reported structure)

This is the historical implementation and decision record. The active roadmap is [BLUECODE_IMPLEMENTATION_PLAN.md](BLUECODE_IMPLEMENTATION_PLAN.md). HLD and LLDs remain requirements. Historical instructions, pending gates, commands and statuses below are preserved as evidence, not current execution instructions. Later entries supersede earlier statuses. Dates are recorded session dates, not inferred commit timestamps.

## Timeline index

| Date | Milestone | Evidence / checkpoint |
|---|---|---|
| 2026-12-12 | Baseline, DB assessment and foundation | a0eb5b2, 654da0f, 30777f6; schema 14 structural |
| 2026-12-12 | Fresh schema 15, backend bootstrap | 3de4ef1, c369c8e, adf9e73 |
| 2026-12-12 | Identity, onboarding, ICP | 7207e5d, 5dc67f4; password recovery deferred |
| 2026-12-12 | Subscription and multi-ICP | 5474c12, 489b49b, 7499d1b; schemas 16–17 |
| 2026-12-12 | Central AI runtime and qualification | schemas 18–23; 77b7803, 56ae790, 72b06ef, 4469de9, 755566c, cd202c0 |
| 2026-12-12 | Discovery integration and UI restoration | 76b937d (schema 25), 38c1490 |
| 2026-12-12–13 | Gmail lifecycle, accounting, outreach, follow-ups, analytics | schemas 26–32; cc1db25 |
| 2026-12-13 | Hosted schema 32 and local acceptance | 140 passed, 0 failed, 1 intentional skip; live OAuth verified |
| 2026-12-13 | GitHub stable promotion | cc1db25, checkpoint/email-local-schema-32 |
| 2026-12-13 | Database diagrams and documentation | Seven local files observed; final documentation commit hash not supplied |

## Latest owner evidence — 2026-12-13

- GitHub atomic push succeeded: stable-version advanced from 56ae790 to cc1db25f1729e50386becfa90f16f7662d4f5ab5. Annotated tag checkpoint/email-local-schema-32 resolves to that commit. Local main and stable-version matched at that point; working tree clean; protected stash retained.
- Hosted schema 25→32 was applied sequentially by owner. Backup was explicitly waived for that rollout only; this is not standing authorization. OAuth table and RPC permissions, catalog and readiness verified. Backend and frontend available locally; navigation/empty states and Gmail connection persistence verified. No live delivery, remote revocation, token refresh, populated analytics or worker acceptance claimed.
- Final local regression 141 total / 140 passed / 0 failed / 1 intentional DB integration skip. Syntax 125, OpenAPI and frontend build passed. Earlier failures and interim counts remain in the original record below.
- Database documentation directory observed with README.md, schema-32-full.eraser, schema-32-overview.eraser, and corresponding PNG and WebP exports. Owner requested commit and stable push; final output/hash not supplied. Diagrams are explanatory, not authoritative SQL; composite keys and constraints are not fully represented.
- Next authorized planning target: BC-01 REG-03 password recovery. No implementation evidence yet.

## Original master plan snapshot (verbatim)

The complete prior plan from the cc1db25 repository archive follows. Its historical roadmap, commands, checklists, decisions, migration hashes, inventories and test results are retained without deletion. Do not execute historical commands against the current repository.

---

# BlueCode OS — Master implementation plan

Updated: 2026-12-12 | Branch: main | Status: BC-03 development batch verified, Phase 05 open, owner review pending

## Authority and execution rules

Read `docs/architecture/HLD.md` and the relevant `docs/architecture/lld/BC-*.md` in full before implementing each phase. These are the requirements; existing code is reusable reference, not a compatibility contract. User-approved changes supersede earlier design decisions. Record conflicts and unresolved decisions here rather than inventing requirements. No legacy customer data or migration chain is required. Preserve useful code, not obsolete behavior. Admin development is on hold; preserve necessary isolation and existing contracts where practical.

Work directly in `C:\Users\navee\Downloads\Bluecode-OS` using a coding agent with repository access. Inspect Git status before edits; preserve unrelated user changes. Implement, run tests, update this file with evidence, review diff, then commit and tag. Do not push, access hosted databases, send live email or invoke paid providers without authorization. Use disposable databases and test doubles; no mock production data. Never commit secrets. Do not mark a phase complete on static inspection alone. Intermediate phases may break legacy application contracts; record those breaks and their owning phase. No need for approval between routine tasks within an authorized phase; stop for material unresolved product decisions or unsafe operations.

## Current checkpoint

- Git baseline `cd202c0` after four approved local BC-03 checkpoints. Owner confirmed hosted schema 23. BC-02 schema 24 is local only. See [consolidated instructions and remaining implementation](#consolidated-checkpoints-and-remaining-implementation--owner-review) below for current scope. The historical log and original phase checklists are not a direction to repeat completed work.

### Historical foundation baseline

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
| 01 | Database foundation | Schema 23 verified for fit, other workflow gates open | checkpoint/db-final |
| 02 | Backend core | Bootstrap active, module integration open | checkpoint/backend-core |
| 03 | BC-01 identity/onboarding | Auth and onboarding active, security and regression open | checkpoint/bc-01 |
| 04 | BC-07 subscriptions | Trial, accounting and multi-ICP foundation active, lifecycle open | checkpoint/bc-07 |
| 05 | BC-03 AI engine | Development fit verified through 3A.5, phase open | checkpoint/bc-03 |
| 06 | BC-02 discovery | Schema 24 and fixture integration verified locally, live gates open | checkpoint/bc-02 |
| 07 | BC-04 outreach | Pending | checkpoint/bc-04 |
| 08 | BC-05 follow-ups/replies | Pending | checkpoint/bc-05 |
| 09 | BC-06 tracking/analytics | Pending | checkpoint/bc-06 |
| 10 | Founder integration | Pending | checkpoint/founder-final |
| 11 | Admin | Hold | Not assigned |

## Phase 01 — Finish database foundation (original checklist)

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
- Schema 23 fit verification recorded below. Remaining database gates belong to their consuming workflows.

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

### BC03 Sprint 3A.3 — qualification integrity (2026-12-12, pending review)
- [x] Reproduced on checkpoint `56ae790` with synthetic data. A direct criteria edit that retained the approval flag let schema 21 reserve edited geography under an old approval. Transaction timestamps also collided on repeated writes.
- [x] Proposed schema 22 in `backend/supabase/upgrade_21_to_22.sql` and the canonical schema. ICP timestamps advance on collisions. Begin, fit AI reservation and finish require current approval. The runtime rejects caller scoring configuration. Readiness requires 22. No catalog, scoring, deduplication key or cycle policy change.
- [x] Owner decision. Temporarily reject all job-linked qualification before usage while BC-02 lacks an authoritative job revision contract. BC-02 must define and persist that contract and prove the selected approved revision matches before integration. Do not guess snapshot keys. Jobless evaluation still uses persisted evidence. No authoritative prospect company type exists, so normal snapshots remain insufficient for weighted scoring. Synthetic ledger tests do not establish real inference.
- [x] `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1` on Node 25.9.0, pnpm 9.15.0 and isolated PostgreSQL 18.6. Syntax 109, import 1, readiness 4, OpenAPI structure and 1 test, AI runtime 44 passed. Populated upgrade and fresh SQL suites passed with pgcrypto in extensions, including unchanged catalog, duplicate rejection, exhaustion and stale completion. Repeat upgrade rejected. Full `pnpm test` exited 1 with 85 passed, 20 failed and one hosted test disabled. Same 20 failures before edits (79 passed, one skipped), covering the retired AI engine, follow-up worker, outreach, prospect reads and registration contract.
- [x] Owner subsequently confirmed hosted schema 22 and invoker permissions. Preserve the deployed 21-to-22 migration.

### BC03 Sprint 3A.3 — independent review corrections (pending approval)
- [x] The runtime accepts only matching completion outcomes. Duplicate or unexpected responses raise errors without returning a provisional fit. Proposed schema 23 updates finish_fit_evaluation to reject invalid scores and status combinations, check deterministic exclusions, and record stale completions as failed with STALE_ICP_REVISION. Preserve input snapshots and accounting links. No historical rows are updated by the migration.
- [x] Both ICP approval RPCs use database timestamps. Active Founder paths return the original review token. Independent application timestamps that differ from the stored revision remain ineligible. No changes to the ICP routes or revision trigger.
- [x] Ran `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1` on disposable PostgreSQL 18.6. Populated upgrade and fresh installation passed, including catalog, invoker grants, schema 21 in-flight preservation, 17 invalid payloads and valid score boundaries. Seven two-session races per path verified blocking for duplicate evaluation, AI reservation, AI settlement, qualification settlement, and edits against completion, reservation and approval. No real inference was performed.
- [x] Syntax 109 JS files plus the concurrency MJS harness, OpenAPI structure and 53 targeted tests passed. Full backend suite exited 1 with 88 passed, the same 20 failures by name and one skipped hosted test, compared with 85/20/1 before these corrections.
- [x] Owner subsequently confirmed hosted schema 23, all three invoker RPCs restricted to service_role, expected catalog, one approved ICP, zero approval mismatches and zero in-flight evaluations at the check. Keep both deployed upgrades immutable. The last Git checkpoint remains `56ae790`. Sprint 3A.3 changes are uncommitted.

### BC03 Sprint 3A.4 — tenant isolation verification (2026-12-12)
- [x] Phase 05 tenant isolation gate. Added `backend/tests/qualification-tenants.sql` to `backend/scripts/verify-qualification.ps1`. Two synthetic Founders under service_role verified workspace, actor, prospect, ICP and evaluation ownership, composite foreign keys, RLS flags, restricted table privileges, independent request keys, expired evidence, suspended and unsubscribed access, cancellation and actor-bound settlement. Initial fixture omitted the required ICP objective. Corrected the fixture and passed both populated upgrade and fresh PostgreSQL 18.6 paths. No hosted changes.
- [x] Local backend readiness passed. Configured Ollama port 11434 refused connections. Local qwen3:4b on 11400 passed system.readiness with 19 input and 10 output tokens, INR 0, 14830.543 ms and Langfuse delivered. From backend in a new PowerShell process use `$env:OLLAMA_BASE_URL='http://127.0.0.1:11400'` then `node --env-file=.env scripts/ai-runtime-smoke.js`. No .env edit. Added sanitized diagnostics in `scripts/ai-runtime-smoke.js` and three passing tests in `tests/ai-runtime-smoke.test.js`.
- Verification already running when the owner switched to single steps: `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -LiveOllamaBaseUrl http://127.0.0.1:11400`. Syntax 110 JS files, OpenAPI structure, 56 targeted tests (1 import, 4 readiness, 1 contract, 50 AI), both tenant suites, integrity suites and 14 two-session races passed. Preserved in-progress `backend/tests/qualification-e2e.mjs`. Both paths stopped at unknown type on real snapshots and passed five simulated controls each. The separate synthetic live Ollama fit control returned failed with trace delivered instead of qualified. Cause undetermined. Harness exited 1 before repeat-upgrade and full regression. Cluster stopped and temporary directory removed. Last full baseline remains 88 passed, 20 failed, 1 skipped.

### BC03 Sprint 3A.4 — interrupted reservation recovery (2026-12-12)
- [x] Phase 05, BC-03.10 and BC-07 SUB-03. Extended the existing pending ledger fixture in `backend/tests/qualification-concurrency.mjs`. After reservation sessions exited, fresh runtime attempts with the same operation key were blocked while pending, uncertain and confirmed. No inference was dispatched. A different request key could not reserve the same logical evaluation. Premature qualification was rejected while pending or uncertain.
- [x] Ran `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -RecoveryOnly` with exit 0. Harness syntax passed, Node accounting and integration tests 9/9, PostgreSQL 18.6 recovery scenarios 2/2 (populated upgrade and fresh schema 23). Four independent-session races per path passed, 8/8 total. A supplied synthetic receipt reconciled each uncertain operation once. A conflicting receipt was rejected. Each fixture retained one confirmed 15-token AI receipt and one qualified unit. Replaying settlement and completion returned duplicate and left both rows and the evaluation unchanged. Cluster stopped and temporary directory removed.
- Scope: evidence-backed reconciliation only. No automatic receipt discovery, production changes, migration, hosted access, tenant-suite rerun, live inference or full regression in this step. No defect demonstrated. The separate live fit failure remains open.
- [x] Sprint 3A.4 acceptance review completed using the owner's independent results below.

### BC03 Sprint 3A.4 — acceptance review (2026-12-12)
- **Decision: PASS for the Sprint 3A.4 technical criteria.** Recommend acceptance to the owner and independent reviewer. Formal sign-off, Git checkpoints and the transition to 3A.5 remain pending. Phase 05 and BC-03 remain open.
- Phase 05 and BC-03 §§8.1–8.2, 10–11. Two-Founder tests verified workspace, actor, prospect, ICP and evaluation isolation, grants and entitlement enforcement. Independent PostgreSQL sessions verified duplicate suppression, stale revisions and single settlement. After interruption, pending and uncertain operations blocked new inference. Receipt reconciliation and completion replay left one confirmed AI event and one qualified unit per eligible fixture. This evidence covers database accounting and runtime dispatch guards. It does not certify exactly-once execution by an external provider.
- **Automatic receipt discovery is not a Sprint 3A.4 requirement.** BC-03 §10.1 permits holding an unknown outcome for explicit resolution when provider reconciliation is unavailable. BC-07 SUB-03 §§5.1–5.3 and T34 require retaining the reservation and reconciling against evidence without blind replay. The supplied-receipt recovery test meets this requirement. Automatic receipt lookup and worker lease recovery were not demonstrated.
- Owner evidence, reused without rerunning the suite: syntax 110/110, targeted 56/56 including runtime 50/50, recovery 9/9 (RecoveryOnly exit 0). Populated upgrade, fresh install, tenant isolation, concurrency, interrupted recovery, exactly-once accounting, synthetic qualification scenarios and temporary cluster cleanup passed. Local Ollama readiness on port 11400 used qwen3:4b, 29 tokens, INR 0, 9224.5961 ms and delivered Langfuse telemetry. Readiness does not clear the separate live fit failure.
- **Open regression tracking.** Full verification exited 1 with 112 total, 91 passed, 20 failed and 1 skipped. No new failures reported. Keep all 20 visible: BC-03 retired engine contract (11, ai-engine), BC-05 worker (6, followup-worker), BC-04 outreach (1, outreach-email), BC-02 prospect read (1, prospect-read) and BC-01 registration/OpenAPI (1, registration-contract). The hosted integration test remains skipped. No waiver or production release approval.

### BC-03 accelerated verification (2026-12-12)
- [x] Task 1. The wrapper checks the expected repository and main branch, verifies the historical Git blob at `56ae790:backend/supabase/01_schema.sql` before setup and uses it for the upgrade regardless of current HEAD. Disposable cluster and cleanup guards retained. Use `-IncludeE2E` for synthetic E2E or `-LiveOllamaBaseUrl http://127.0.0.1:11400` for synthetic plus live. Neither can be combined with recovery-only.
- [x] `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -RecoveryOnly` exited 0. Node 9/9, PostgreSQL 18.6 populated and fresh 2/2, eight session races, one receipt and one qualified unit per fixture, cleanup confirmed. Six in-memory preflight checks passed (default, synthetic, live, conflicting switches, non-loopback URL, missing schema). HEAD remained 56ae790. No commit created to simulate a later checkpoint.
- [x] Task 1 optional routing. Ran the wrapper preflight and disposable database sections in memory with `-IncludeE2E`, excluding the separate Node suite and final regression commands. Exit 0. Upgrade and fresh integrity and tenant suites passed, 14 races, 2 unknown-type guards and 10 synthetic controls passed. Repeat migration refused and temporary cluster removed. Sandbox DNS failed to resolve the pnpm pin, then `pnpm --version` in backend outside the sandbox confirmed 9.15.0.
- [x] Task 2, Sprint 3A.5. After the initial approval block the owner explicitly authorized local synthetic inference and sanitized loopback telemetry. Added allowlisted diagnostics before assertion in qualification-e2e.mjs (node --check passed). Ran the same targeted database sections as Task 1 with `-LiveOllamaBaseUrl http://127.0.0.1:11400`. Reproduced HTTP 200, required evidence present, numeric scores with non-evaluated status, AI_INVALID_RESPONSE, 312 tokens, failed settlement state and persisted failure, trace delivered, exit 1. The provider schema allowed incompatible fields. A status-first discriminated schema produced a valid insufficient_data result (300 tokens, exit 1). Restored the original field order with mutually exclusive score/status branches. Prompt, rubric, strict validator and expected qualification unchanged.
- [x] Final targeted rerun exited 0. qwen3:4b returned valid evaluated output, both evidence references, persisted qualified at 80 (relevance 0 under existing weights), 274 confirmed tokens, INR 0, one qualified unit, Langfuse delivered. This synthetic control verifies integration, not relevance calibration. Real snapshots retained unknown type and zero dispatches. Both database paths passed, all three clusters removed. `cd backend` then `node --test tests/ai-runtime-fit.test.js tests/ai-runtime-qualification.test.js` passed 22/22.
- [x] Task 3. `node --test tests/ai-engine.test.js` reproduced all 11 AI_LEGACY_DISABLED failures. Per Phase 05, Sprint 1C.3 and BC-03 §§3–4, 10–11, migrated the 11 cases to the registered ICP workflow, Ollama and accounting adapters with synthetic transport. Lost save now checks evaluation acknowledgement and retained receipt. Registered dispatch checks actor, workspace, model and version. Access, strict configuration, entitlement, concurrency, invalid output, HTTP error, partial usage, abort/deadline and lost settlement cases check fail-closed behavior and replay prevention. Retired engine and outreach.generate explicitly rejected. Development mock and fallback expectations superseded by local-only execution. BC-04 owns draft persistence and draft units. Caller cancellation and durable worker leases remain separate worker integration work. Reservation interruption and provider abort are tested independently.
- [x] First migrated run 10/11. A 503 discarded reported counts. The Ollama adapter now retains sanitized counts while rejecting error responses and settling uncertain. Valid-looking error output, non-JSON errors and partial counts covered. `node --test tests/ai-engine.test.js tests/ai-runtime-provider.test.js tests/ai-runtime-integration.test.js tests/ai-runtime-accounting.test.js` passed 25/25 including all 11 migrated cases, no skips. Legacy production code remains disabled.

#### Task 4 — final accelerated batch verification (2026-12-12)

- [x] Ran `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -LiveOllamaBaseUrl http://127.0.0.1:11400` from repository root. Syntax 110/110, OpenAPI structure and 57/57 targeted checks (import 1, readiness 4, OpenAPI 1, runtime 51). Populated 21→22→23 and fresh 23 passed with unchanged catalog, history, restricted grants, tenant controls, exactly-once accounting, 14 independent-session races, 2 unknown-type controls and 10 simulated E2E controls. Repeated upgrade refused. Temporary PostgreSQL stopped and removed.
- [x] Second successful local synthetic qwen3:4b qualification on fresh schema 23 again persisted 80, retained both required references, confirmed 274 tokens at INR 0, recorded exactly one qualified unit and delivered sanitized Langfuse metadata. No real prospect was qualified. The positive control uses an explicitly synthetic company type. No hosted verification or migration performed.
- [x] Full regression ran once, exit 1. Baseline 112 total, 91 passed, 20 failed, 1 skipped. Current 113 total, 103 passed, 9 failed, 1 skipped, 0 cancelled. Eleven previously failing engine cases migrated and one new schema regression passed. No new failures identified. Hosted integration remains skipped. Outstanding failures remain visible and unwaived.
  - BC-05 followup-worker.test.js (6) — unsubscribe, suppression, bounce, credential refresh/thread send, receipt recovery and final deadline.
  - BC-04 outreach-email.test.js (1) — submission, tracking and mailed links.
  - BC-02 prospect-read.test.js (1) — workspace and prospect resolution.
  - BC-01 registration-contract.test.js (1) — policy and OpenAPI agreement.
- **Decision.** Technical checks passed for the authorized development fit and runtime reconciliation batch. Full regression remains red. Owner sign-off, Phase 05 completion and production release remain open. AI-08 projection and AI-09 durable worker coverage are separate dependencies. Production provider, pricing, observability, final intelligence methodology and release checks remain deferred. Keep job-linked qualification closed until BC-02 defines revision provenance. Preserve unknown company type and unresolved requalification policy. No BC-02 work started.

## Consolidated checkpoints and remaining implementation — owner review

### Four cumulative Git checkpoints (historical, already created — do not repeat)

Static review on main at `56ae790`, empty index. All 19 changed paths accounted for. Compared the two shared files with HEAD in memory, checked relative imports, script and fixture paths against each cumulative file set, and confirmed the schema-21 prefix, embedded 22 upgrade and 23 suffix. No missing required local file found. No isolated commits built or tests rerun. Prior results above describe the combined tree. A test run with later unstaged files present cannot certify an intermediate commit.

| Order | Scope and dependency check |
|---|---|
| 1 · 3A.3 | Eight whole files plus the two partial files below. Runtime, integrity SQL, both immutable upgrades, canonical schema, readiness 23 and matching tests travel together. Base supplies engine, seed and schema 21. No wrapper required. |
| 2 · 3A.4 | Five files. Wrapper uses checkpoint 1 SQL, existing Node tests, the tenant and concurrency fixtures and the historical Git blob. Smoke script and test paired. Default and `-RecoveryOnly` need no E2E file. Reserve both E2E options for checkpoint 3. |
| 3 · 3A.5 | Remaining changes to both shared files plus E2E. Uses checkpoint 2 wrapper, checkpoint 1 RPCs and existing Ollama success path. No dependency on the HTTP error correction. |
| 4 · Runtime reconciliation | Adapter and all 11 migrated engine tests together, including 503 usage preservation. Stage this consolidated plan once here so earlier commits make no forward acceptance claims. No phase-wide tag. |

**Commands for later approval only.** Start at the expected Downloads/Bluecode-OS checkout on main. Verify the index is empty, inventory unchanged and tags unused. Keep Git history through `56ae790`, PowerShell 7, PostgreSQL 18 tools, Node and backend pnpm 9.15.0 available for verification. Local services and private configuration are only needed for live checks. Never stage secrets or reapply these upgrades to hosted Supabase. Review each diff before committing. Stop on a failed command or unexpected content.

```powershell
git status --short --branch
git rev-parse --short HEAD
git cat-file -t 56ae790:backend/supabase/01_schema.sql
git diff --cached --stat
git tag --list 'checkpoint/bc-03*'

git add -- backend/src/ai/runtime/qualification.js backend/src/core/readiness.js backend/supabase/01_schema.sql backend/supabase/upgrade_21_to_22.sql backend/supabase/upgrade_22_to_23.sql backend/tests/ai-runtime-qualification.test.js backend/tests/core-readiness.test.js backend/tests/qualification-integrity.sql
# Split with s or edit with e. Stage evaluateFit's server-only configuration,
# the matching setup helper change and direct scorer environment test only.
# Exclude fitOutputBranch, schema replacement, fitWorkflow import and status test.
git add -p -- backend/src/ai/runtime/icp-fit.js backend/tests/ai-runtime-fit.test.js
git diff --cached --check
git diff --cached
git commit -m "fix(bc-03): enforce qualification revision and completion integrity through schema 23"
git tag checkpoint/bc-03-sprint-3a3-integrity

git add -- backend/tests/qualification-tenants.sql backend/tests/qualification-concurrency.mjs backend/scripts/ai-runtime-smoke.js backend/tests/ai-runtime-smoke.test.js backend/scripts/verify-qualification.ps1
git diff --cached --check
git diff --cached
git commit -m "test(bc-03): verify tenant isolation, interrupted recovery and single settlement"
git tag checkpoint/bc-03-sprint-3a4-isolation

git add -- backend/src/ai/runtime/icp-fit.js backend/tests/ai-runtime-fit.test.js backend/tests/qualification-e2e.mjs
git diff --cached --check
git diff --cached
git commit -m "fix(bc-03): bind fit generation scores to status and verify local qualification"
git tag checkpoint/bc-03-sprint-3a5-qualification

git add -- backend/src/ai/runtime/ollama.js backend/tests/ai-engine.test.js docs/BLUECODE_IMPLEMENTATION_PLAN.md
git diff --cached --check
git diff --cached
git commit -m "fix(bc-03): retain reported error usage and reconcile runtime regression coverage"
git tag checkpoint/bc-03-runtime-reconciliation
git status --short
```

#### Final safety review — supersedes the earlier local gate

- Only submission.js calls Gmail send. Disabled the unmounted legacy helper. Initial and follow-up claims check BC-07 and approved revisions. Manual replies require confirmation and incoming evidence. The undeployed 29→30 candidate and canonical schema now block different request IDs on the same thread during SENDING or DELIVERY_UNKNOWN. Independently review the updated hash above. No other migration changed.
- Worker restart uses persisted authorization and lease checks. An existing attempt requires matching receipt evidence before settlement. Follow-up generation rejects missing or mock providers before persistence. Initial mock drafts remain blocked by email_accounting. Failed sync and ambiguous senders block follow-up delivery. Review in Gmail, pause or cancel, then resync after resolution. No override. A reply after the final check cannot recall an external call.
- Per-workspace batch request uniqueness and AI operation keys protect identical retries. A new key is a new request. For interrupted batches inspect saved drafts and ledger before authorizing missing selections. No automatic recovery. Keep revocation uncertainty blocked under the Sprint 1 procedure. Focused BC-03 through BC-07 review only.
- PostgreSQL -EmailOnly exit 0 on populated and fresh paths including fresh-ID retry before and after uncertainty, later settlement, repeat refusal and cleanup. Focused lifecycle, outreach and follow-up tests 25/25. Syntax 125/125. Single full run with dotenv disabled reported 138 entries, 136 passed, one guarded skip and one module-load failure in error-mapping.test.js (missing Supabase URL). With fixture URL and key, error mapping and follow-up worker passed 14/14 including mock rejection. No second full run. Prior build and OpenAPI evidence retained.

### Phase 05 acceptance still open

References below use [BC-03 LLD](architecture/lld/BC-03-ai-intelligence.md) §§1–13 and [HLD](architecture/HLD.md) §§5–7, 10.2 and 11. “Now” means feasible after approval, using local fixtures. Keep the recorded development passes above. Close only the missing evidence. No approved confidence cutoff, partial-match rubric, new provider or model-quality target is implied.

| Package and authority | Current boundary and missing work | Feasibility and dependencies | Evidence for acceptance |
|---|---|---|---|
| AI-01/07 §§4, 8–9 | Schema 23 and history verified. Trace legacy score consumers, existing indexes, retention and downstream eligibility against current evaluations. | Now for source and query review. BC-02 retention rules and BC-06 consumers govern integration. | Consumer mapping, tenant query plans, multi-ICP history, no legacy promotion, no expired evidence use. Preserve historical receipts and necessary restrictions. |
| AI-04/05 §§4–5, 11, 13 | Exact match and strict output work. Real company type has no authoritative mapping. Complete versioned geography, industry, size, type, pain point and exclusion mapping with provenance. | Fixtures now. BC-01 approved context and BC-02 Hunter fields, licensing and expiry required for real data. Owner decides optional, partial and missing-field policies. | Alias, range, unknown, unconstrained and exclusion cases. No inferred type, invented counts, reweighting or charge for incomplete evidence. |
| AI-04/05 §§5–5.1, 11 | Both live controls scored 80 with zero relevance. Assess grounding and repeatability on contrasting cases before changing prompt, model or rubric. | Now with synthetic relevant, irrelevant, ambiguous and adversarial examples. Owner reviews expectations. | Compare relevance, cited facts and missing information independently of qualification. Check injection, unsupported claims, nulls, bounds, 69.99 vs 70, 90 and 100. Verify the LLD 91 arithmetic example separately from any unapproved partial matcher. Record latency, usage and versions. |
| AI-06/07 §§7–8, 11 | Jobless development fit works. Job IDs blocked. No active discovery caller. Connect accepted results, blocked reasons and current-revision eligibility to persisted jobs. | Contract review now. BC-02.01–06, .09–10 must supply the approved revision writer and evidence. BC-07 owns multi-ICP, retry and cross-cycle consumption. | Wrong tenant, stale, unverifiable, expired and duplicate jobs stop before inference. Test one company across ICPs, concurrent last unit, retained blocked fit, history and no double charge. Verify 25/50/100, qualify before DM, maximum three contacts, one recommendation and no automatic outreach. |
| AI-08 §9, §11 | Existing pages are placeholders in App.jsx. No mounted intelligence read path. Derive Prospects, Leads, detail/history and Dashboard from persisted evaluations. | Read model and synthetic UI now after choosing evaluation vs prospect IDs. BC-02 contacts, BC-04 selection and BC-06 totals follow. | Two tenants, selected ICP, current vs historical revisions, search, stable pages, distinct companies, Hot/High/Medium/Low/Unscored boundaries, fit vs final, provisional labels, pending/blocked/error/empty states. Only eligible Leads, no provider on reads, no sensitive fields. |
| AI-09 §§3, 8, 10.1–2, 11 | Process lock and supplied-receipt recovery verified. Durable claim, attempt tracking, lease renewal/expiry, bounded retry, cancellation and restart across workers remain. | Local fault fixtures now. Share job ownership with DIS-03 and entitlement with SUB-03/04. Decide operational bounds before deployment. | Race workers at the cap, interrupt before/after dispatch, settlement and persistence. Reclaim only safe work, recheck approval and entitlement, retain late costs in original period. Hold ambiguous outcomes for evidence, no blind redispatch. Automatic receipt discovery is not a prerequisite. |
| AI-02/03/09 §§3, 10–11, 13 | Local Ollama/Langfuse verified. Complete production configuration, workflow budgets, OpenAI/LangSmith adapters, provider/attempt IDs where available, pricing and trace linkage. | Mock contracts now. Production needs model, rates, FX, privacy, telemetry retention and budget decisions with BC-07. | Mock success, 429/backoff, deadlines, malformed responses, no fallback, unknown vs zero vs estimated/confirmed cost, trace outage/redaction and safe errors. Authorized bounded provider checks before enablement. |
| AI-10/11/12 §§6–7, 13 | Trigger, buying signal, intent and final qualification deferred. Production rejects fit-only. | Blocked on teammate evidence definitions and approved final method. BC-02 supplies facts, BC-07 gates cost. | Verify poor fit stops, good fit awaits intelligence, no fabricated signals, no provisional promotion. Later test approved sources, freshness, deduplication, weights, threshold, rejection and final-score transitions. |
| Phase 05 gate §§10.3–11, HLD §10.2 | Full suite red. Founder projections, operational aggregates, production security and integration evidence incomplete. | Module batches below. Admin features held by owner. | Reconcile aggregate usage, failures and telemetry without private content. Verify auth, discovery, Gmail, API, browser, builds and Founder/Admin isolation. Record deferred gates and any separately approved rollout evidence. |

### Dependency-aware implementation order

These are proposed work batches within the existing phases. Each row names likely edit targets, not a new directory or API mandate. Paths use `M = backend/src/modules`, `AI = backend/src/ai/runtime`, `F = frontend/src/pages`. For each affected route include `backend/src/bootstrap/modules.js`, `backend/docs/openapi.json`, `frontend/src/api.js`, `frontend/src/App.jsx` and relevant `backend/tests` as applicable. Only auth, Founder onboarding and ICP routers currently mount. Preserve existing UI. Apply Phase 01/02 security, contract and database checks with the owning batch. For necessary schema changes preserve deployed history, pair a separate incremental upgrade with canonical SQL and readiness, and verify fresh/populated paths and grants before rollout.

| Order and LLD packages | Deliverable and likely files | Depends on | Exit evidence |
|---|---|---|---|
| 1 · BC-03 AI-08 read contract | Define company/evaluation identity, revision selection and eligible provisional projections. Start with scoped reads in M/founder/reads.js, M/prospects/routes, F/Leads.jsx, Prospects.jsx and ProspectIntelligence.jsx. | Checkpoint review and ID choice. Use existing schema with fixtures. No discovery implementation needed. | AI-08 read cases above including two-Founder negative tests and no inference on refresh. Defer contact and report joins to their owners. |
| 2 · BC-01 REG-01–09, §§14–16 | Reconcile legal manifest and registration, close session/CSRF, onboarding, multi-ICP, trial and recovery gaps. M/auth, M/founder, M/icp, frontend/src/legalDocuments.js, F/Login, SettingsPage, ICPBuilder and ICPReview. | Existing auth and schema. SMTP decision for REG-03. | Four policies agree, atomic registration without trial, rotation/replay/logout/reset, stale approvals, booking URL, resume, dismissal and unclaimed empty states. |
| 3 · BC-07 SUB-01–05, §§8–10 | Complete lifecycle, cap, period and history enforcement using M/subscriptions/entitlement.js, M/billing, M/founder/onboarding.js, F/PlansPricing.jsx and allowance SQL. | BC-01 identity. Resolve cycle decisions before affected cases. | T01–36 across consumers. Concurrent claim/caps, cancellation, expiry, period reset, late settlement and preserved catalog. PayU stays disabled. |
| 4 · BC-03 AI-04/05/09 and BC-02 DIS-01–04/09 | Run calibration independently. Agree evidence and snapshot writer, then durable job ownership and accounting before dispatch. AI/icp-fit.js, workflows.js, engine.js, accounting.js, M/prospects/services/discovery.js, routes/discoverFilters.js, infrastructure/providers/hunter/client.js under backend/src. | Batches 2–3 for dispatch. BC-02 start needs owner approval. Hunter mapping and cost bounds. | Calibration and worker cases above. Explicit manual trigger, capped batches, no silent filter widening, bounded paging and resumable jobs. |
| 5 · BC-02 DIS-05–10 and BC-03 AI-06–08 | Persist normalized companies and ICP links, integrate revision-safe qualification then DM lookup, progress and selection. M/prospects, AI/qualification.js, F/Prospects, DecisionMakers and Leads. | 1, 3, 4. Keep job path closed until contract and negative tests pass. | Tenant dedup, manual records preserved, partial/zero results, suppression, expiry, accurate credits, primary override and AI-06/08 cases above. Mock Hunter first. |
| 6 · BC-04 OUT-01–06/09–11 | Audit legacy paths, enforce domain restriction and eligibility, register supported context, templates, drafts, immutable revision approval. M/outreach/services/generation.js and message.js, AI/workflows.js, F/Outreach.jsx. | 3, 5 and approved development eligibility. | Truthful context, injection resistance, individual and ≤10 batch, partial failures, edit invalidation and concurrent exact recipient/content approval. |
| 7 · BC-04 OUT-07–14, BC-05 FUP-01, BC-06 TRK-01 | Audit tracking and scheduler before changes. Secure one Gmail mailbox, sequential queue, acceptance/reconciliation, tracking and one sequence. M/integrations, M/outreach/services/delivery.js, routes/tracking.js, M/followups/worker.js, backend/src/infrastructure/providers/gmail/client.js, F/GmailCallback.jsx. | 3, 6. Confirm OAuth, encryption and durable domain identity. | No implicit sends, stale/suppressed checks, refresh/disconnect, duplicate/uncertain acceptance, category and total caps, old links and exactly one sequence. Hold Admin features. |
| 8 · BC-05 FUP-02–05, §§4–9 | Founder-controlled follow-ups and stop checks. M/followups/{workflow,signals,worker,routes,config}.js, AI/workflows.js, F/FollowUps.jsx. | 7 and BC-07 revalidation. | Two stages maximum, original mailbox/thread and actual sent context, delayed action, pre-send reply race, opt-out/bounce, sync failure, final check and no resend. Only scheduling and monitoring automatic. |
| 9 · BC-06 TRK-05 → 02/03 → 04 → 06, §§4–11 | Reconcile committed events, Dashboard, Pipeline, reports and PDF. M/dashboard, M/founder/reads.js, M/outreach/routes/tracking.js, F/Dashboard, Pipeline and Reports. | TRK-01 in 7, 1/3/5/8 for metrics. Paid reports need authoritative completed cycles. | Safe redirects, dedup, distinct accepted companies, pilot targets 50/25/15, UTC period boundaries, locked reports reveal nothing, seven sections and PDF agree. No meeting inference or invented metrics. |
| 10 · Phase 10 and production gates | Founder journey, API, backend/tests, frontend build, setup docs and Admin isolation smoke. Complete remaining AI-02/03/09–12 gates separately when decisions land. | Integrated modules. Production dependencies below. | HLD §10.2, negative paths and restart tests, complete regression comparison, migrations if needed, provider evidence labeled. No production acceptance from development results. |
| Hold · Phase 11 BC-08 | Existing admin/ and M/admin only after explicit release of hold. | Founder completion and owner direction. | Aggregate reconciliation, separate authentication, no private contact, message, token or secret exposure. |

### Nine outstanding regressions from Task 4

Paths relative to `backend/tests`. Preserve failure visibility until the owning behavior passes. These are contract assignments, not new root-cause findings.

| Cases | Owner and closure |
|---|---|
| 1 · registration-contract.test.js:14 | Batch 2 REG-01/09. Compare currentAgreements.js, actual policy files, Founder manifest and active OpenAPI. Preserve all invalid-consent checks. |
| 1 · prospect-read.test.js:10 | Batches 1/5 DIS-08 and AI-08. Verify scoped company list and outreach association using the active session contract. Preserve independent reads without restoring global workspace loads. |
| 1 · outreach-email.test.js:15 | Batch 7 OUT-07/08/12/14 and TRK-01. Verify explicit Gmail submission, manual tracking and previously mailed links. |
| 3 · followup-worker.test.js:78 | Batches 7–8 FUP-01/04. Unsubscribed, suppressed and permanent bounce each stop without sending. |
| 1 · followup-worker.test.js:83 | Batch 8 FUP-03. Refresh credentials and preserve thread only on explicit Founder send. Approval alone must never send. |
| 1 · followup-worker.test.js:86 | Batches 7–8 OUT-08/11 and FUP-03. Recover Gmail acceptance after lost database acknowledgement with one submission. |
| 1 · followup-worker.test.js:93 | Batch 8 FUP-01/04. Reconcile legacy read-count expectation with mandatory pre-dispatch sync and final deadline. Preserve race protection and no implicit send. |

### Decisions to obtain before the affected work

- **Read and evidence contracts** — Choose evaluation vs prospect identifiers and current-selection semantics first. BC-01/02 owners must confirm revision provenance, Hunter-supported filters, legitimate company-type source, contact ranking ties, credit semantics, expiry, suppression and licensed retention. No inferred type or guessed snapshot key. Review alias and exclusion mapping and relevance examples before policy changes.
- **Identity and billing** — Confirm SMTP/Nodemailer deployment, recovery/session policy, cookie domains, legal reacceptance and retention. BC-07 must settle timezone, month-end, early renewal, trial overlap, downgrade/pretrial ICP selection, multi-ICP and cross-cycle qualification, manual reply/follow-up reservations, historical report access and unknown-cost bounds. No price changes, PayU activation or automatic renewal.
- **AI and operations** — Teammate supplies trigger taxonomy, buying-signal evidence and intent/final methodology. Confirm model benchmarks, provider terms, pricing/FX, trace privacy, lease/retry limits, deployment topology and recovery objectives. Keep OpenAI and LangSmith behind the production gate. No silent fallback.
- **Mail and analytics** — Verify Gmail scopes, refresh/token encryption, receipt lookup, production pacing and quotas, lawful restriction retention and aliases. Confirm production timing, ambiguous automatic replies and optional AI classification. BC-05 explicit send governs any older automation wording. Verify HTTPS tracking, privacy, reporting eligibility and ambiguous classification rules. Meeting scheduling remains deferred.
- **Authorization** — Use local fixtures first. External paid calls, real mail, hosted rollout, Git writes and Admin development remain separately controlled. Owner subsequently approved the four checkpoints and BC-02 integration. See the implementation log below.

## BC-02 implementation from cd202c0 — uncommitted
- Sprint 1 files retained. Sprint 2 local gate passed. Added schema 24 job snapshot, submit/progress and readiness, authenticated POST/GET and OpenAPI. First upgrade exposed unqualified CREATE under pg_catalog. Corrected to public. PowerShell wrapper -DiscoveryOnly passed populated and fresh paths, concurrency, ownership, immutability, capped size and repeat rejection. Contract, registration, readiness and OpenAPI tests 20/20. Fixed obsolete null positive timestamps, added negative case. No hosted change.
- [Hunter v2 reference](https://hunter.io/api-documentation/v2) documents free Discover, up to 100 companies, paid pagination, ISO country, headcount and company-type filters. Returned domain and organization do not establish classification. Domain Search reports credits, not an approved INR conversion. Preserve nulls, no fallback source.
- Sprints 3–4 SQL gate. -DiscoveryOnly passed both paths for independent claims, lease fencing, renewal, held expired dispatch, late receipt, duplicate settlement rejection and one unit for duplicate domains. Preserved existing 30-day Hunter expiry. No paid requests.
- Sprints 5–6. After the snapshot gate, bound job-linked begin, AI reserve and completion to founder, current revision, prospect membership and live lease. On both paths deterministic provider fixtures passed unknown-type no-dispatch and complete-evidence discovery → centralized runtime → qualified → DM with one unit each. Worker and runtime qualification tests 18/18. Contact candidates require matching role and personal email. Only unambiguous seniority/confidence dominance recommends a primary. No arbitrary ties. Production DM dispatch blocked pending cost contract.
- Sprint 7. Mounted scoped reads and primary selection. Existing Founder navigation uses Discovery.jsx for Prospects, Leads, history and Decision Makers. Company detail uses prospect ID, lead detail uses evaluation ID. Refresh and polling read stored results. Provisional fit stays separate from final. The prospect-read regression now uses actual Founder browser transport and cookie sessions against local Express with fixture storage, preserving identity, stored signals, contact, size and score checks. The retired global workspace expansion is superseded by scoped reads. Actual BC-04 resolution remains deferred.
- During verification an oversized local command left the read RPC absent. Reassembled the migration and canonical SQL. Budget fixture initially tried to reserve INR 2000 after an incurred INR 1. Corrected the fixture to assert the remaining INR 1999 was reserved before checking exhaustion. No catalog changes.
- Final verification from the repository root (PowerShell 7, PostgreSQL 18, backend pnpm 9.15.0). The commands below are for independent review. The full wrapper includes the database and runtime checks. No live provider or hosted DB required.
```powershell
Push-Location backend
node --test tests/discovery-contract.test.js tests/discovery-worker.test.js tests/prospect-read.test.js tests/registration-contract.test.js tests/ai-runtime-qualification.test.js tests/core-readiness.test.js tests/openapi.test.js
Pop-Location
pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly
pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -IncludeE2E
Push-Location frontend
node node_modules/vite/bin/vite.js build --outDir "$env:TEMP\bc02-build-$([guid]::NewGuid())"
Pop-Location
git diff --check
git status --short
```
- Targeted 39/39, syntax 115/115, import, readiness, OpenAPI structure and inventory, AI runtime passed. Both local paths passed (schema 21 populated through 23 to 24 and canonical 24 with seed), including repeated upgrade refusal, unchanged catalog and historical evaluations, duplicate submissions, leases, interrupted provider receipt, qualification and DM accounting, primary selection, tenant checks, cancellation, stale history, limits and BC-03 SQL/concurrency/fixture E2E. Temporary cluster removed. Founder production build passed. Browser interaction and real Hunter behavior unverified.
- Full regression once, exit 1. 124 total, 116 passed, 7 failed, 1 skipped vs 113/103/9/1. The six BC-05 worker failures and one BC-04 outreach failure remain unwaived. No new failures identified. No unrelated implementation started.
- **Open gates.** No hosted rollout, paid calls or Git writes. Deploy only after separate approval of upgrade_23_to_24.sql plus matching backend readiness 24. A separate backend process (scripts/discovery-worker.js) consumes existing jobs only. Do not start it against real data during verification. Development defaults are 90-second lease, 25-second heartbeat, three attempts and 15-second provider timeout. Operational limits require review. Uncertain Hunter outcomes require explicit receipt reconciliation using the stored operation and lease. No automatic replay.
- No provider-backed type or description assumed from Discover filters. Confirm eligible source, filter taxonomy (including unsupported B2B, free-text exclusions and geographies), approved retention and Hunter pagination capability. Domain Search has fixture-only pricing injection. Live paid dispatch remains disabled until the INR bound and actual usage conversion are approved. Confirm ranking ties, multi-ICP and cross-cycle reuse, lease recovery for ambiguous AI work, and real model calibration separately. No full BC-02 checkpoint or phase closure yet.

### BC-02 independent review corrections — local schema 24 only
- Confirmed duplicate-domain observations mixed the current job's type with cached company fields. Store the normalized observation, Hunter operation and original request time on the job item. Bind job-linked scoring to that observation and display the persisted evaluation facts. Do not backfill missing fields or refresh shared records. Apply the existing Hunter expiry window from request time, retain stricter prospect expiry and reject domain mismatch. No change to cross-cycle policy.
- Company-only joins exposed contacts outside their target roles. Bind returned contact IDs and preferred contact to the job item. Require current qualified evaluation, membership, matching target role, tenant, visibility and expiry for scoped selection. PATCH /api/decision-makers/{id} now requires evaluationId and primary=true. Update Founder and OpenAPI together. Existing company-wide primary metadata cannot authorize a scoped selection.
- Show owned profiles including stale and draft revisions for saved results, preserving ICP selection on history links. Require exact current approval in the UI and database for submission. Tests cover an edited ICP, two role sets, one domain, incomplete and conflicting observations, shared edits and attempted cross-evaluation primary selection.
- Production provider dependency (BC-03 §§3,10). reserve_ai_execution still stamps runtime_ai.provider as ollama. Before supporting another model provider, bind the trusted adapter identity to reservation, receipt, pricing and trace metadata and verify reconciliation. No new LLM integration here. Hunter classification, description, reuse/retention review, paid credit conversion and INR bound remain open.
- Initial local database run caught an ambiguous evaluation column. Qualified the RPC argument and reran successfully. 40/40 targeted Node tests, OpenAPI structure, Founder Vite build and whitespace validation passed. Prior full suite remains 124 total, 116 passed, seven existing BC-04/05 failures, one skipped. No full-suite rerun for this review.
- Resumed independent verification: no PostgreSQL processes remained from interrupted session; initial stale wrapper PID was absent. Fresh `-DiscoveryOnly` completed exit 0 on PostgreSQL 18.6. Both populated schema 21→22→23→24 and fresh schema 24 passed. New delayed-receipt tests confirmed request-time expiry is not extended; job observation updates are denied to service_role; two-ICP contact, evidence and primary scoping passed. Existing schema-21 in-flight rows, BC-03 integrity/tenant/concurrency/synthetic paths, catalog and repeated-upgrade guards passed. Cluster stopped and verified removed.
- Targeted Node suites passed: 40 tests, no failures. Frontend build passed. A supplementary aggregate command mistakenly included discovery-db.mjs as a standalone Node test. That fixture requires port/database/temp-directory arguments and failed its precondition; the wrapper invokes it with those arguments and passed. Do not count that misuse as an implementation regression.
- Remaining gate: independent review of schema 24 and approval before applying upgrade_23_to_24.sql to hosted schema 23. Hunter evidence and paid credit/INR bound remain explicit blockers. Ollama-specific usage metadata remains a future provider-independence dependency. No full suite rerun.

### BC-02 final migration safety gate — local schema 25
- Reproduced the discovery ceiling defect on the pre-correction function: a 25-item effective job accepted 32 unique existing-company observations from an oversized receipt because the loop bounded only newly inserted prospects. New-prospect allowance settlement was zero, as before; the defect was the job item count.
- Added `upgrade_24_to_25.sql` without changing deployed upgrade history. The receipt now limits newly accepted per-job discovery items to the operation's reserved count while separately counting only newly inserted prospects for allowance settlement. Canonical schema and readiness target 25 were updated; plan prices and allowances are unchanged.
- Added DB regression fixtures for oversized reused-company receipts, exact service-role-only RPC grants, and interruption after confirmed AI usage settlement but before evaluation completion. Upgrade (schema 21→25 with populated schema-21 history) and fresh schema-25 installation both passed on local PostgreSQL 18.6. Catalog integrity, historical evaluation preservation, effective-count cap, zero new-prospect charge for reuse, and repeat-upgrade refusal passed. The synthetic settled-AI interruption test verified one confirmed AI receipt, no qualified allowance event, retained `fit_processing`, and `paused:RECONCILE_AI` after lease expiry; no inference redispatch path is offered.
- Targeted Node tests: readiness, discovery contract and worker suites passed 14/14. Disposable DB discovery fixture passed on both installation paths, including tenant/ICP checks and qualification/DM accounting. Temporary loopback cluster was stopped and its verified temporary directory removed. No full regression rerun; the previously tracked seven failures remain unchanged.
- Recovery limitation remains explicit: if a worker dies after AI settlement but before `finish_fit_evaluation`, the job pauses for reconciliation because the model result is not durably stored. Current controls prevent blind inference redispatch and duplicate qualification allowance use, but do not automatically complete this evaluation. Resume requires an approved reconciliation path; no output reconstruction or cross-cycle policy is inferred here.
- Local migration gate: `upgrade_24_to_25.sql` passes disposable upgrade and fresh-install verification. Hosted Supabase remains untouched; hosted schema 23 still needs the separately reviewed 23→24 and 24→25 migrations in sequence. No production migration approval implied.

### BC-01 Sprint 1 Gmail lifecycle — local schema 26
- Added `upgrade_25_to_26.sql` and appended the same SQL to canonical `01_schema.sql`; readiness now expects schema 26. The migration adds durable OAuth state records (one-way state digest, Founder/workspace/session binding, expiry, one-use deletion and service-role-only access) and mailbox reauthorization state. Existing schema 21–25 migrations and catalog values were preserved.
- OAuth callback consumes the matching persisted state atomically before code exchange; checks signed state, session, origin and active Founder; rejects expiry, replay and concurrent state reuse. Reconnect requires verified Google identity, retains the prior encrypted refresh token only for the same still-usable connected mailbox, and rejects incomplete initial grants or unsafe mailbox replacement. Disconnect requests provider revocation and retains historical mailbox identity. Refresh calls are coalesced in-process; invalid grants mark the mailbox disconnected and needing reauthorization. Settings/callback UI reports status and errors without enabling outreach dispatch.
- Disposable local PostgreSQL 18.6 verification: `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly` exited 0. Populated schema-21 history upgraded through schema 26; canonical fresh schema 26 installed; both paths passed OAuth expiry, tenant/Founder/session binding, replay protection, independent-session simultaneous consumption and insertion, discovery ceiling, interrupted-settlement recovery, catalog integrity, existing discovery/qualification protections, and repeat-upgrade refusal. Temporary loopback cluster stopped; verified temporary directory absent. Hosted Supabase and actual environment files were not accessed.
- Gmail targeted tests: `node --test tests/gmail-lifecycle.test.js tests/gmail-recovery.test.js` — 5/5 passed, including wrong-session rejection before exchange, denial-state consumption, first-time missing-refresh rejection, same-account reconnect, changed-account rejection, disconnect/revocation, tenant-bound encryption and coalesced concurrent refresh. Backend `node scripts/check.js` passed syntax for 117 JavaScript files; `node --test tests/app-import.test.js` passed 1/1. `node scripts/validate-openapi.js` passed; `node --test tests/openapi.test.js tests/core-readiness.test.js` passed 5/5. Frontend `npm run build` passed.
- Final full regression: `node --test tests/*.test.js` exited 1 with 130 total, 122 passed, 7 failed and 1 skipped. The seven failures are the same tracked baseline set (six `followup-worker.test.js` legacy cases and one `outreach-email.test.js` legacy contract); no additional failure appeared. Compared with the recorded baseline of 124 total, 116 passed, 7 failed and 1 skipped, the six added passing tests are Gmail lifecycle/recovery coverage. The one skipped tenant repository test remains skipped. Failure assertions were not removed or weakened. Follow-up and outreach repairs remain assigned to BC-05/BC-04.
- **Sprint 1 local implementation complete; independent review/migration approval gate remains.** Hosted schema is not changed by this work. Before any rollout, independently review `upgrade_25_to_26.sql` and canonical schema/readiness alignment, then separately authorize applying the migration to hosted schema 25. Live OAuth, real credentials, messages, hosted migration and production Gmail behavior remain unverified. No commit or tag was created.

### Sprint 1B candidate (local verification pending)
Mailbox transition RPC serializes begin, consume, finalize and disconnect per workspace; consumed state remains until completion/cancellation/expiry. Refresh persistence compares the original encrypted credential. Disconnect is local-only in this candidate to avoid delayed Google revocation invalidating a replacement grant. This is a behavior change requiring owner approval and does not close the BC-04 remote revocation requirement. No hosted rollout authorized. Database and full regression verification remain pending.

### Email Sprint 1 — local lifecycle verification
- Owner baseline 131/123/7/1 supersedes the earlier 130-test run. The earlier six-test increase included five Gmail cases. Preserved Sprint 1B 25→26 (5053C656982CC6B8BA78B124B2455A788F637243DB98045BCF3C0B926A0647C4). Added 26→27 (3881CABF07826682F052CFCCC0FA6900565DA5F31F3E7B3B7D471609ECAD43CF). Hosted last confirmed 25. Verify version before any separately authorized deployment.
- PostgreSQL serializes refresh claims across instances. A minute lease fences stale responses. Reconnect verifies prior mailbox and retains rotated refresh tokens. Disconnect erases local credentials before one revocation attempt. Cancellation without credentials can restart immediately. Google revocation affects the project and can propagate asynchronously (https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke). No SQL lock recalls an external call.
- Recovery proposal pending owner acceptance. After provider acknowledgement, independently verify removal in Google Account connections, check workspace, disconnected state and matching operation, then a DB operator can call public.confirm_gmail_removal(workspace_uuid, revocation_uuid) once. Lost acknowledgement or crash remains blocked pending provider evidence and independent intervention. No timeout release or blind retry. Never expose this helper to app roles.
- From root, pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly exit 0 on local PostgreSQL 18.6 populated and fresh through 27. Confirmed finish, cancellation, revoked session, identity, contention, expired lease, stale writes, operator permissions, replay, history, catalog and cleanup. node --test backend/tests/gmail-lifecycle.test.js backend/tests/gmail-recovery.test.js backend/tests/core-readiness.test.js backend/tests/openapi.test.js backend/tests/app-import.test.js passed 13/13 including mocked remote errors and pre-dispatch disconnect. Backend node scripts/check.js 117 passed and node scripts/validate-openapi.js passed. Frontend npm run build passed. Corrected fixture rate limiting via independent instances, mock state ordering, duplicate fixture name and SQL delimiter after failed runs. No hosted or live provider checks.

### Email Sprint 2 — BC-07 local accounting foundation
- Added 27→28 (417A864ECB798AEC9D0F49CD1B0368157D2AD50566840553951C5CF4F1297488), canonical and readiness 28. email_accounting and subscriptions/email.js reuse reserve_allowance, settle_allowance, subscription_one_live and usage_events. Dispatch claims are never automatically reclaimed. Failed settlement needs non-submission evidence. Unknown actual cost remains null and can be reconciled.
- pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -EmailOnly passed both local paths including Starter 100+100+100, duplicate reservations, competing claims, expiry, held uncertainty, late acceptance, duplicate receipt, wrong actor, grants, repeat refusal, preserved catalog and cleanup. Fixed paid fixture default trialing and Windows line endings. node --test backend/tests/email-accounting.test.js backend/tests/core-readiness.test.js backend/tests/openapi.test.js passed 7/7. OpenAPI structure passed. No UI contract change. This is the internal ledger gate only. Delivery integration remains with Sprint 3. BC-04 §349 and BC-05 §82 leave manual conversation replies and cross-cycle policy unresolved. No live Gmail cost assumed.

## Approved email accounting policy — 13 December 2026

Each outgoing submission requires explicit Founder authorization and active entitlement. Reserve one total email unit. Initial, F1 and F2 also reserve their own category. A manual reply in an existing conversation consumes only the total. Receiving a reply consumes nothing. Settle once on Gmail acceptance. Retain uncertain reservations. A newly authorized follow-up uses the current period after renewal. Reconcile earlier reservations against their original period.

Only the server may apply a verified Gmail direct incremental cost of ₹0 for the configured project. Block live dispatch if pricing is unknown. Account separately for AI and infrastructure. The plan catalog is unchanged.

### Email Sprint 3 — outreach integration progress
- Local 28→29 (8A86383F3C404054AA20594752CE247456352D38CCA89062CFC4E048A72E0F67) passed -DiscoveryOnly on both paths including stale edit, exact approval, cancellation, competing claims, uncertain then confirmed submission and domain restriction. 29→30 (0DC5F6128E231973BD1A9048D0457766CB8E46711CCC956DE1528D7F5C58D6BD) passed -EmailOnly on both paths including total-only replies and aggregate exhaustion. Cleanup passed. Gmail zero-cost activation requires separately verified server configuration GMAIL_VERIFIED_ZERO_COST_CLIENT_ID matching GOOGLE_CLIENT_ID. No actual config changed.
- node --test backend/tests/outreach-email.test.js backend/tests/outreach-runtime.test.js backend/tests/gmail-recovery.test.js backend/tests/openapi.test.js backend/tests/core-readiness.test.js passed 14/14. Outreach regression migrated from obsolete bearer auth and unauthenticated callbacks to session cookies, CSRF, PKCE and exact revision. AI correctly rejected an unprovided test link, now inserted by explicit edit. Original thread, incoming reply, suppression, tracking aliases and duplicate checks retained. Founder npm run build passed. Remaining integration checks include restart handling and follow-up dispatch. No live providers used.

### Email Sprint 4 — BC-05 local verification
- 30→31 (1360EA6CACF3A1D59B323D24BF684C40FD0D0DC5AA082BCE4AD35BB88B1DCCAD) -EmailOnly and -DiscoveryOnly passed upgrade/fresh, cleanup, competing leases, original mailbox/thread checks, stale lease denial, two explicit sends and current period after renewal. Active worker requires separate process node scripts/email-worker.js. Do not start against live data during local verification.
- node --test backend/tests/followup-worker.test.js backend/tests/followups.test.js backend/tests/openapi.test.js backend/tests/outreach-email.test.js backend/tests/core-readiness.test.js passed 26/26. Worker uses workspace identity instead of fabricating a browser session. Existing approval-triggered sending and draft expiry assertions were superseded by explicit send authorization, mandatory thread reread, indefinite due status and the second follow-up before final check per BC-05. Retained unsubscribe, suppression, bounce, mailbox error, receipt recovery and no-resend assertions. Automatic reply headers excluded, ambiguity blocks dispatch. No real Gmail acceptance claimed.

### Email Sprint 5 and consolidated local gate — 13 December 2026

Schema 32 adds workspace dashboard, pipeline and pilot reporting from committed observations, receipts, reply intent and allowance usage. Distinct message counts limit repeated pixel and link events. Gmail acceptance is submission only. Opens can be automated. A booking link does not establish a meeting. Meeting counts remain unavailable. Monthly reports stay locked pending verified paid-cycle evidence. Pipeline booking-link recognition compares against the current configured URL and can miss older links.

- The approved policy above supersedes earlier pending BC-07 decisions. Manual replies use total only. Incoming mail is free. No paid activation, plan change or automatic renewal. Only configure GMAIL_VERIFIED_ZERO_COST_CLIENT_ID after verifying the Gmail project and direct incremental price. An unknown price blocks dispatch.
- The local gate passed. Hosted rollout and live acceptance remain closed. Draft generation runs sequentially in the initiating request, up to ten selected contacts. Interrupted generation may leave a partial batch. Inspect persisted revisions and AI usage before any explicit retry. No automatic regeneration. Mock provider tests use injection and the mock UI blocks real generation and sending. Production AI provider validation is outstanding. Reply intent uses rules. Review ambiguous mail manually. Approval and send are separate individual actions.
- Worker polling requires separate deployment of backend/scripts/email-worker.js and approved timing configuration. Workspace claims serialize submissions. The polling interval is not a global rate limit. No worker was started against live data. A stopped sequence releases only an unclaimed reservation. Reconciliation requires unique matching Sent evidence including envelope, subject, Message-ID and thread where known. Automatic and manual recovery both read the original scoped ledger cost. No blind resend.
- PostgreSQL 18.6 with synthetic data and simulated roles passed populated upgrade and fresh install, grant checks, catalog, history, duplicate migration rejection and cleanup. DiscoveryOnly passed through 32 before the last stop trigger. EmailOnly passed both paths after the trigger including unclaimed release. These checks do not test hosted PostgREST, hosted roles or Google.
- Combined focused tests 40/40. After correcting the follow-up worker's missing cost field, node --test tests/followup-worker.test.js tests/outreach-email.test.js passed 11/11. Final syntax 125/125, OpenAPI structure passed. Backend regression from 131 total, 123 passed, 7 failed, 1 skipped to 139 total, 138 passed, 0 failed, 1 skipped. The tenant repository integration test requires explicit RUN_DB_INTEGRATION and database credentials. Kept off to avoid hosted access. Frontend production build passed, 1871 modules, main chunk 517.27 kB warning. No browser, PDF or live provider acceptance claimed.

#### Migration order and SHA-256

Hosted last reported at 25. After separate authorization, verify actual version, backup and recovery, pause dispatch, check exact file bytes and apply only the next matching incremental migration in order. Stop on any discrepancy. Verify version after each, then catalog, grants, readiness and PostgREST relationships before enabling traffic. Never apply the fresh schema over existing data.

```text
upgrade_25_to_26.sql 5053C656982CC6B8BA78B124B2455A788F637243DB98045BCF3C0B926A0647C4
upgrade_26_to_27.sql 3881CABF07826682F052CFCCC0FA6900565DA5F31F3E7B3B7D471609ECAD43CF
upgrade_27_to_28.sql 417A864ECB798AEC9D0F49CD1B0368157D2AD50566840553951C5CF4F1297488
upgrade_28_to_29.sql 8A86383F3C404054AA20594752CE247456352D38CCA89062CFC4E048A72E0F67
upgrade_29_to_30.sql 0DC5F6128E231973BD1A9048D0457766CB8E46711CCC956DE1528D7F5C58D6BD
upgrade_30_to_31.sql 1360EA6CACF3A1D59B323D24BF684C40FD0D0DC5AA082BCE4AD35BB88B1DCCAD
upgrade_31_to_32.sql CB79EADE630E66172E5D8C6A2AC413D79DD03528F61D5FB54F746A9D816A1477
```

#### Independent local verification in PowerShell

Use a fixture-only shell with local PostgreSQL 18. The discovery path also exercises email. Use -EmailOnly in its place for a narrower check.

```powershell
Set-Location 'C:\Users\navee\Downloads\Bluecode-OS'
git diff --check
pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly
Push-Location backend
$env:RUN_DB_INTEGRATION='false'
$env:DOTENV_CONFIG_PATH='NUL'
$env:SUPABASE_URL='https://fixture.invalid'
$env:SUPABASE_SERVICE_ROLE_KEY='fixture'
node scripts/check.js
node scripts/validate-openapi.js
node --test tests/gmail-*.test.js tests/email-accounting.test.js tests/outreach-*.test.js tests/follow*.test.js tests/core-readiness.test.js tests/openapi.test.js tests/app-import.test.js
node --test tests/*.test.js
Pop-Location
Push-Location frontend
npm run build
Pop-Location
```

#### Separately authorized live acceptance

1. Keep delivery disabled and the worker stopped. Verify OAuth redirect, scopes, consent, encryption and session configuration with a designated test Founder and mailbox. Inspect only sanitized state.
2. Cancel and restart consent, connect, check mailbox identity and refresh. Reject replay, another session and different-account replacement. Reconnect the same account without losing a usable encrypted credential.
3. With explicit test account revocation approval, disconnect, check local invalidation and remote removal. Follow Sprint 1 operator confirmation above. If uncertain, keep reconnect blocked. Verify reconnect after confirmed removal.
4. Only after separate send authorization and pricing verification, use a controlled recipient. Verify exact revision approval, one submission, one allowance settlement, tracking and incoming reply stop. Exercise both follow-up stages on a separate unanswered thread with a new Founder action for each. Check reports, historical access and cross-workspace denial. Never resend to diagnose uncertain delivery.

#### Proposed checkpoint inventory

38 modified and 18 new files including inherited work. No removals. One atomic checkpoint keeps canonical SQL, readiness, OpenAPI, UI and tests together. Review all paths and contents before staging. The following PowerShell is for separate owner authorization only. No Git writes performed.

```powershell
$paths = @(
  'backend/docs/openapi.json' # modified
  'backend/scripts/verify-qualification.ps1' # modified
  'backend/src/bootstrap/modules.js' # modified
  'backend/src/core/readiness.js' # modified
  'backend/src/infrastructure/providers/gmail/client.js' # modified
  'backend/src/modules/followups/fields.js' # modified
  'backend/src/modules/followups/routes.js' # modified
  'backend/src/modules/followups/worker.js' # modified
  'backend/src/modules/followups/workflow.js' # modified
  'backend/src/modules/founder/reads.js' # modified
  'backend/src/modules/integrations/routes/mailAuth.js' # modified
  'backend/src/modules/outreach/routes/index.js' # modified
  'backend/src/modules/outreach/routes/tracking.js' # modified
  'backend/src/modules/outreach/services/delivery.js' # modified
  'backend/src/modules/outreach/services/message.js' # modified
  'backend/supabase/01_schema.sql' # modified
  'backend/tests/app-import.test.js' # modified
  'backend/tests/core-readiness.test.js' # modified
  'backend/tests/discovery-db.mjs' # modified
  'backend/tests/followup-worker.test.js' # modified
  'backend/tests/followups.test.js' # modified
  'backend/tests/openapi.test.js' # modified
  'backend/tests/outreach-email.test.js' # modified
  'docs/BLUECODE_IMPLEMENTATION_PLAN.md' # modified
  'docs/architecture/HLD.md' # modified
  'docs/architecture/lld/BC-04-personalized-outreach.md' # modified
  'docs/architecture/lld/BC-05-followup-reply-management.md' # modified
  'docs/architecture/lld/BC-07-subscription-billing-management.md' # modified
  'frontend/src/App.jsx' # modified
  'frontend/src/components/MailActivity.jsx' # modified
  'frontend/src/components/MailboxSettings.jsx' # modified
  'frontend/src/pages/Dashboard.jsx' # modified
  'frontend/src/pages/FollowUps.jsx' # modified
  'frontend/src/pages/GmailCallback.jsx' # modified
  'frontend/src/pages/Outreach.jsx' # modified
  'frontend/src/pages/Pipeline.jsx' # modified
  'frontend/src/pages/Reports.jsx' # modified
  'frontend/src/pages/SettingsPage.jsx' # modified
  'backend/scripts/email-worker.js' # new
  'backend/src/ai/runtime/outreach.js' # new
  'backend/src/modules/outreach/services/batches.js' # new
  'backend/src/modules/outreach/services/reconcile.js' # new
  'backend/src/modules/outreach/services/submission.js' # new
  'backend/src/modules/subscriptions/email.js' # new
  'backend/supabase/upgrade_25_to_26.sql' # new
  'backend/supabase/upgrade_26_to_27.sql' # new
  'backend/supabase/upgrade_27_to_28.sql' # new
  'backend/supabase/upgrade_28_to_29.sql' # new
  'backend/supabase/upgrade_29_to_30.sql' # new
  'backend/supabase/upgrade_30_to_31.sql' # new
  'backend/supabase/upgrade_31_to_32.sql' # new
  'backend/tests/email-accounting.test.js' # new
  'backend/tests/email-db.mjs' # new
  'backend/tests/gmail-lifecycle.test.js' # new
  'backend/tests/gmail-recovery.test.js' # new
  'backend/tests/outreach-runtime.test.js' # new
)
if ((git branch --show-current) -ne 'main' -or (git rev-parse --short=7 HEAD) -ne '38c1490') { throw 'Review baseline' }
if (git diff --cached --name-only) { throw 'Review index' }
if (Compare-Object $paths @(git status --short -uall | ForEach-Object { $_.Substring(3) })) { throw 'Review inventory' }
git add -- $paths
if ($LASTEXITCODE) { throw 'Staging failed' }
git diff --cached --check
if ($LASTEXITCODE) { throw 'Review staged changes' }
git diff --cached
# Only after approving the staged diff
git commit -m "Integrate Gmail lifecycle, email accounting, outreach, follow-ups and reporting through schema 32"
if ($LASTEXITCODE) { throw 'Commit failed' }
git tag -a checkpoint/email-local-schema-32 -m "Local email verification through schema 32"
git status --short
```

### Schema 32 deployment and acceptance - 13 December 2026

- Hosted Supabase upgraded sequentially from schema 25 to 32.
- All seven migration version checks passed.
- OAuth state table and application RPC access restrictions verified.
- Subscription plan catalog preserved.
- Final backend regression: 141 total, 140 passed, 0 failed,
  1 intentional database integration skip.
- Backend syntax and OpenAPI validation passed.
- Backend health and database readiness passed.
- Founder frontend navigation and empty-state acceptance passed.
- Live Gmail OAuth connection and persisted connection status
  after browser reload verified.
- OAuth conflict protection observed during an outstanding
  connection attempt; subsequent connection succeeded.
- Database recovery backup skipped by explicit owner decision.
- Live email delivery, remote revocation, populated analytics,
  live allowance settlement and follow-up worker acceptance remain open.
- No production release, remote push or stable branch promotion.

## 2026-12-13 — REG-03 local acceptance

Owner execution: schema 33 populated and fresh paths passed, including recovery grants, cooldown, pending delivery, attempts, concurrent verify/reset, revocation, stale hash and limiter. Regression 150 total, 149 passed, zero failed, one intentional integration skip. Syntax 129, OpenAPI passed; frontend build exit 0. No hosted migration or live SMTP. Subsequent hardening patch changes the undeployed migration; prior checksum and test results do not attest to the revised migration.

## 2026-12-13 — REG-03 hosted acceptance and stable checkpoint

Owner verified hosted schema 33 password recovery, live SMTP OTP receipt, verification, password reset and new login. Hardened local regression 149 passed, zero failed, one intentional skip. Auth limiter returned 429 on dashboard after reset; restart cleared in-memory counters and owner deferred limiter isolation. Old-password rejection and live old-session revocation not independently verified. Functional commit `ccf0bf7`, documentation commit `cd7c3a7`, both promoted to stable-version with tags `checkpoint/bc01-schema-33` and `checkpoint/schema-33-database-docs`.

## 2026-12-13 — BC-07 core subscription closure (schema 35)

- A: internal paid activation and renewal after expiry, unique payment reference, UTC monthly periods, trial cancellation immediately and paid cancellation at period end; no public activation endpoint.
- B: immutable reservation identity, active workspace and period checks, category/total email balance, manual replies, original-period accounting. Initial accounting SQL assertion failed; timestamp correction uses one clock_timestamp sample per usage invocation. Both disposable paths then passed.
- C: lifecycle status, remaining days, period-aware usage, cancellation confirmation, history pagination and disabled payment messaging in existing Founder UI. Three helper tests passed; Vite build passed (1872 modules, 521.90 kB main chunk warning).
- D: backend 152 tests, 151 passed, zero failed, one intentional tenant repository integration skip; syntax 131 files, OpenAPI structural validation passed. Populated and fresh PostgreSQL 18.6 tests passed lifecycle/accounting, email reservation/concurrency/uncertainty/late settlement and recovery regression; repeated upgrade refused; temporary cluster removed.
- Owner screenshots showed active trial, zero-use allowance bars, history, paid-plan unavailable message and Gmail connection visibility. Owner applied hosted 33→34→35 and verified both lifecycle RPCs deny anon/authenticated and allow service_role. Corrected health URLs `/api/health` and `/api/ready` returned ok/ready with Supabase connected, schema current and plans verified.
- Migration SHA-256 (Windows CRLF): 33→34 `3596759D3053D7D1A1F93D43867CB214F9F7B4EF2F00565F6F0CB714A7436DDA`; 34→35 `8FAA6D619B353649B2B8380006BAC82585B3C540F8377EDA513B81A53FD5F88A`. Reconstructed LF hashes respectively `cdf5d1d935cdea1e61c9ea7b62d167c49baee044df1315a7e313b52101a907f7` and `b0177e603ce549b0ed0807318f334bfc380f9e33aa0fa566077f114fedfdff63`; CRLF conversion reproduces owner hashes.
- Acceptance limited to tested core scope. PayU/Admin deferred; live paid activation, cancellation, expired-account restrictions, populated usage, concurrent paid activation, full cross-consumer reconciliation, legacy Admin compatibility and production hardening remain open. No live paid calls or email sends performed for this checkpoint.
- Checkpoint target `checkpoint/bc07-schema-35`; actual commit and remote promotion pending owner execution. Next BC-03.

## BC03-A runtime audit

2026-12-13 · Phase 05 · local implementation for owner review. Started clean on main at `219b804bbbceac281de930a1a5ded6a7f7adf734`. The schema 35 checkpoint tag, stable-version and local origin/stable-version reference resolved to that commit. No fetch or promotion performed.

### AI consumer inventory

Scope follows HLD BC-03, BC-03 LLD §§3, 5 and 7–10, the BC-01/02/04/05/06/07 module contracts, mounted routes in `backend/src/bootstrap/modules.js` and schema 35 SQL. Below, `runtime/` means `backend/src/ai/runtime/` and `modules/` means `backend/src/modules/`. All three active business calls share `runtime/engine.js`, the local Ollama adapter and `runtime/accounting.js`. Langfuse is optional telemetry only.

| Consumer and source | Current path and provider | Accounting and validation | Status and remaining work |
|---|---|---|---|
| BC-01 ICP builder, `frontend/src/pages/ICPBuilder.jsx` | Founder form constructs and saves ICP fields directly | No inference or AI charge. Profile validation and approval stay separate | Active deterministic flow. Keep outside AI execution |
| BC-02 discovery and BC-03 fit, `backend/scripts/discovery-worker.js`, `modules/prospects/services/discovery-worker.js`, `runtime/{qualification,icp-fit,workflows}.js` | Explicit job, lease and server snapshot → `begin_fit_evaluation` → `intelligence.icp_fit` v1 via Ollama when needed → `finish_fit_evaluation`. Hunter filtering and contact search are separate | `fit:<evaluation>` with server actor and tenant. Validate evidence references and status, score deterministically, check completion before returning. Exclusions and insufficient evidence can bypass inference. Qualification units are separate | Active development fit only. Preserve approved revision, job evidence, unknown company type, qualified-only contacts and threshold 70. B recover results, D investigate identical 80 scores with zero relevance |
| BC-04 initial draft, `frontend/src/pages/Outreach.jsx`, `modules/outreach/{routes/index,services/batches}.js`, `runtime/outreach.js` | Explicit POST `/api/outreach/generate`, up to ten leads. Context-bound `draftEngine` resolves `outreach.generate` v1 on the shared engine. Generic access disabled | `outreach:<batch>:<lead>`. Strict schema, subject, CTA, evidence keys and booking URL checks. Revision written separately after settlement | Active. B address partial batch interruption. F retain scoped input, independent approval and explicit send |
| BC-05 draft, `frontend/src/pages/FollowUps.jsx`, `modules/followups/routes.js`, `runtime/outreach.js` | Explicit PATCH `/api/follow-ups/:id` generate with server conversation history. Same scoped Ollama workflow | `followup-draft:<sequence>:<requestId>`. Same draft checks, reject mock output, persist body via `followup_action` after settlement | Active. SQL expects `outreach.generate`. Reconcile proposed `outreach.followup` and `outreach.followup.generate` names with persistence and receipts together in F |
| BC-05 reply analysis, `modules/outreach/services/{delivery,message}.js`, `modules/followups/worker.js` | Thread sync, sender/reply classification and keyword intent rules | No model or AI charge. Genuine replies stop follow-ups independently of intent | Active rules only. Proposed `outreach.reply_analysis` / `outreach.reply.classify` inactive. F review names and eligibility while keeping stop logic independent |
| Diagnostic, `backend/scripts/ai-runtime-smoke.js`, `runtime/workflows.js` | Explicit local Ollama `system.readiness` v1, optional Langfuse | Unbilled. Exact empty input and single ready status | Active diagnostic, no business output. No live run in A |
| Legacy draft, `modules/outreach/services/generation.js`, `backend/src/ai/{engine,config,providers,observability,workflows,usage}.js` | Unmounted generator calls disabled engine (`AI_LEGACY_DISABLED`). Old chat, mock and fallback paths remain isolated | Legacy workflow validation and `reserve_ai_run` / `finish_ai_run` are outside active accounting | Retired. Unsafe to reconnect. Preserve explicit rejection and legacy unit coverage. Historical `backend/tests/ai-usage.integration.js` and `ai-usage-local.py` target obsolete generation flow |
| Demo, `frontend/src/mock-backend/mockBackend.js` | Browser-only simulated outreach response | No provider, entitlement or authoritative validation | Demo only. Never accept as production content or usage |
| Future intelligence, `runtime/workflows.js` | Trigger, buying signal, intent and recommendation workflows outside the allowlist | Disabled before charge or inference. No approved schemas in the active registry | Deferred pending approval. BC-06 projections and BC-07 accounting do not invoke models |

### Findings and changes

- Previously the engine and adapter each computed receipts, every adapter inherited zero cost, and the observer generated its own trace ID. The shared contract now declares `name`, `model` and `generate({prompt,schema,traceId})`, returning provider, model, structured content and usage. The engine prepares prompts before reservation and rejects identity mismatches. Missing or invalid counts stay null. Derive totals only from valid counts. Only trusted local Ollama has verified zero direct incremental cost.
- Schema 35 stores Ollama identity in `reserve_ai_execution`, uses `reserve_allowance` for eligibility and budget checks with zero AI units and cost, and accepts only token counts and latency in `settle_ai_execution`. Block incompatible providers before the real ledger or inference. Paid pricing, currency conversion and provider-specific usage reconciliation remain open in C. No catalog, scoring, SQL, RPC or public HTTP changes.
- Engine and adapter busy flags protect only their own process. The database enforces workspace/operation uniqueness, actor checks and immutable original period attribution. Duplicate reservations block dispatch. Invalid responses retain measured usage. Timeouts and lost settlement acknowledgements require reconciliation. No automatic retries. Settled usage alone cannot reconstruct a validated result lost before business persistence. A trace ID correlates one attempt across adapter, metadata-only telemetry and internal result or error. It is neither durable identity nor billing evidence.
- The sample now describes active development settings, including `OLLAMA_NUM_CTX`, `AI_OBSERVABILITY` and `LANGFUSE_HOST`. Example port 11400 matches the reported listener. Runtime default remains 11434. Old AI/fallback flags do not control the active runtime. Production adapters and a selectable isolated development mock remain open. Only test doubles exercised the provider contract here. No fallback, live calls, real configuration edits or new policy decisions.
- Changed `backend/.env.example`, `backend/src/ai/runtime/{accounting,config,engine,observability,ollama}.js`. Added `backend/src/ai/runtime/provider.js`. Adjusted fixture declarations and assertions in `backend/tests/{ai-engine,ai-runtime-accounting,ai-runtime-engine,ai-runtime-fit,ai-runtime-integration,outreach-runtime}.test.js` and `backend/tests/{discovery-db,qualification-concurrency}.mjs`. Added `backend/tests/ai-runtime-contract.test.js`. Documentation in `docs/BLUECODE_IMPLEMENTATION_PLAN.md` and this history. No removals, dependencies, frontend, architecture or diagram changes. No migration or checksum. No commit or tag.

### Local verification

- From `backend` using fixture credentials, disabled dotenv and `RUN_DB_INTEGRATION=false`, `node --test tests/ai*.test.js tests/outreach-runtime.test.js tests/discovery-worker.test.js tests/followup-worker.test.js` exited 0 (93/93, then 94/94 after adding the model mismatch case). `node --test tests/*.test.js` exited 0 (159 total, 158 passed, zero failed, one opt-in tenant repository test skipped). Seven new cases cover provider eligibility, malformed prompts, usage, trace correlation, identity, configuration and mismatched Ollama responses.
- From the root, `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -IncludeE2E` first exited 1 before database startup (pnpm 9.15.0 resolution, sandbox DNS 11001). Retry with registry access exited 1 (psql 3) on the obsolete schema 24 assertion in `qualification-integrity.sql` after successful populated upgrade and discovery checks. Cluster removed. Updated the exact version assertion to 35 in `backend/tests/qualification-{integrity,tenants}.sql` and `backend/tests/qualification-{concurrency,e2e}.mjs`. All disposable environment and role guards retained.
- Same wrapper after fixture correction exited 0. Syntax 133 files, import 1/1, readiness 4/4, OpenAPI structure and inventory 1/1, AI runtime 58/58. Bundled `pnpm test` repeated the same 158 passes, zero failures, one skip. These counts overlap. PostgreSQL 18.6 loopback populated 21→35 and fresh 35 passed catalog, grants, two-Founder isolation, entitlement, independent-session duplicate reservation and settlement, stale approval, interrupted pending/uncertain execution with zero redispatch and one qualification unit after receipt recovery. Synthetic E2E on both paths confirmed unknown type bypass, valid 30-token receipt, invalid output, uncertain timeout, lost settlement and lost completion acknowledgement. Wrapper repeat-upgrade checks passed and temporary directory was removed.
- No live inference, receiver, hosted database, production pricing, frontend build or stable promotion attempted. The simulated lost-settlement case still leaves a confirmed usage event and processing evaluation. This proves the recovery gap. BC03-B is the next unit after owner review.

## BC03-B1 durable execution ownership

2026-12-13 · Started clean on main at `1569f975a4fa5df63015f15f34eba92d9b941407` (`checkpoint/bc03-a-runtime`). Local stable-version and origin/stable-version resolved to `219b804`. BC03-A accepted by owner. Hosted schema 35 unchanged. No remote verification.

### Local contract

HLD §§6–7 and BC-03 execution/receipt requirements, BC-07 pre-dispatch entitlement and original-period settlement, and BC-02 lease and approval requirements apply. Schema 35 already provides a bigint execution ID (`usage_events.id`, returned as decimal text), creation time, workspace and actor, unique workspace/operation, composite subscription FK and immutable reservation terms. It lacked request binding, a claim and a dispatch boundary. Reuse this row with five nullable fields, no second ledger or historical backfill. Schema 36 readiness requires the coordinated backend and database upgrade.

- The server hashes the rendered prompt and output schema as a JSON pair with SHA-256. Only the digest and attempt trace ID are persisted alongside existing workflow, shared workflow/prompt version, Ollama provider and model. The fingerprint is byte-sensitive. A new prompt, schema, model or version cannot reuse a managed key. No private prompt, output, credentials or raw fencing token stored.
- `claim_ai_execution` serializes on the workspace, owner and reservation. Reserve and claim commit together. A random UUID is returned to the winner only. Store its SHA-256 digest. The 60-second pre-dispatch window is a local engineering default, independent of model latency and subject to operational review. An expired claim can rotate the fence only on the same pending, undispatched request. Duplicate responses include the existing ID and state, never the token. Legacy records without a fingerprint always block dispatch regardless of outcome.
- `dispatch_ai_execution` verifies the fence, pending status, unexpired claim, active workspace and original subscription, budget and existing fit authorization. Expired or cancelled entitlement releases unused pre-dispatch usage as failed. Only a committed, acknowledged first marker permits inference. Engine busy flags remain process-local optimizations. A lost dispatch acknowledgement, crash after marking or ambiguous transport cannot justify another call.
- `settle_claimed_ai` requires the original dispatch fence, including after expiry. It delegates to the existing receipt and allowance rules. New RPCs use SECURITY DEFINER with fixed pg_catalog, pg_temp search path, qualified references and service-role-only execution among application roles. Helpers are private. The invoker trigger checks the migration owner to prevent service-role DML and legacy settlement bypass. Preserve common ownership of these functions. Direct AI row deletion and actor reassignment are blocked, including cascades. Review retention/deletion procedures before production. TRIGGER and TRUNCATE privileges removed from application roles on this ledger. Other business operations retain their existing DML and accounting paths.

```text
reserved + claimed (pending, one transaction)
  ├─ expired before dispatch → new claim on same ID, old token fenced
  ├─ entitlement denied before dispatch → failed
  └─ dispatching (pending + marker, permanently fenced)
       ├─ ambiguous → uncertain → explicit receipt → confirmed or failed
       └─ known receipt → confirmed or failed
```

A confirmed outcome with settled receipt completes the provider/accounting step. It does not prove business application. A pending dispatch marker may represent zero or one actual calls. No guarantee of exactly-once external execution. A worker that loses the token cannot independently settle or reclaim after dispatch. Missing receipt or result requires reconciliation. The token is never sent to the model, trace or Founder. No new public API, pricing, scoring, automatic retry, mock fallback or production activation.

### Verification and next gate

- From `backend` with fixture credentials and dotenv disabled, `node --test tests/ai*.test.js tests/outreach-runtime.test.js tests/outreach-email.test.js tests/discovery-worker.test.js tests/followup-worker.test.js tests/core-readiness.test.js` exited 0. First 103/103, then 104/104 after an explicit lost-dispatch acknowledgement test. Zero failures or skips. `node scripts/check.js` exited 0, 134 JS files. `node --check` on each of `tests/{ai-ownership,qualification-concurrency,qualification-e2e,discovery-db}.mjs` exited 0.
- From root, `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -OwnershipOnly` exited 0. PostgreSQL 18.6 on loopback, populated upgrade through 35→36 and fresh canonical 36, retained legacy pending/uncertain/confirmed AI and prior evaluation records, unchanged catalog, repeat migration rejected. Both databases passed RPC access, incompatible operation identity, tenant/actor checks, direct mutation and invalid transition rejection, expired claim takeover, no replay after marking or uncertainty, suspension, expiry, original-period settlement and qualification regression. Independent blocked sessions returned claimed/duplicate, dispatching/denied and settled/duplicate. Synthetic Ollama and telemetry only. Temporary directory removed. Lost settlement acknowledgement still produced confirmed usage and fit_processing on both paths.
- Migration `backend/supabase/upgrade_35_to_36.sql` SHA-256 `E97A840E36F02EC86680B32282F759A3369E4E5B64C9FA76F6CD80873491C3D6` (Windows CRLF after line-ending normalization). Canonical suffix identical. No deployed migrations changed. Full wrapper and regression left for the owner. No production provider, hosted SQL, diagrams, commit, tag or promotion.
- Before deployment review Supabase function ownership, grants, RLS and PostgREST behavior. Quiesce old workers before any coordinated migration. Schema 35 clients cannot participate in ownership. Next after approval is B2 validated result persistence with atomic settlement, then B3 business recovery and explicit reconciliation, then B4 acceptance.

## BC03-B1 integrity correction

2026-12-13 · Clean start at `011a573`, tag `checkpoint/bc03-b1-schema-36`, stable refs `219b804`. Prior owner evidence 162 passes, zero failures, one skip. Per owner, hosted schema 35 remains unchanged. Corrected only unreleased schema 36. Windows CRLF SHA-256 `DFAF64C657F6E770DDA262DF0276DAEF71C63E77A858F21D115C5C6F667F1FE3` supersedes the recorded B1 hash. Canonical suffix identical (15,301 bytes). Recreate disposable databases already on the previous local 36. Never replay the migration on 36.

- Before correction, inline local PostgreSQL probes on the checkpoint reproduced unmanaged confirmed usage, erasure of measured uncertain tokens and expired-owner failure of a suspended reservation (exit 0). Initial discovery probe failed during fixture setup (exit 1, incomplete startup). With that fixture corrected, sessions 42844/33884 rotated discovery ownership while permitting stale dispatch (exit 0).
- B1-01 revoked application access to legacy AI reservation/settlement helpers. Guard category and metadata at insert and on both sides of update, plus deletion. General accounting remains available for other categories. Service-role users cannot fabricate new legacy receipts for downstream workflows. Historical AI rows retain their identity and never become dispatchable. Existing invoker settlement remains available to the migration owner for a verified historical receipt. The fixture checks this in a rolled-back transaction. No operator automation added.
- B1-02 identical uncertain receipts resolve as duplicates. Known input, output, total and latency cannot change or disappear. Compatible unknown fields may be filled. Tests compare the full row after rejected writes. Existing provider, cost, reservation, original period and terminal protections remain in force.
- B1-03 check expiry under lock before any dispatch-side mutation, again after entitlement locking and immediately before the marker. Expired owners leave the pending record unchanged. Existing late settlement remains valid.
- B1-04 lock the evaluation and its discovery job through the dispatch commit and recheck identity, lease, stopped/status, evidence and revision. Workspace locking serializes qualification, discovery_step and accounting. The independent discovery claimer locks only its job with SKIP LOCKED and never waits for that workspace. Both orderings verified with independent blocked sessions. Jobless qualification preserved.
- First `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -OwnershipOnly` exited 1 (psql 3, SQL dollar quotation typo). Fixed in migration and canonical SQL before rerunning. Final exit 0, 66 PASS markers. Upgrade/fresh session pairs respectively for replacement first 35804/19916 and 34980/40652 (denied), dispatch first 43360/34640 and 40084/34492 (one marker), conflicting settlement 34232/40548 and 41312/18284 (settled/rejected).
- `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly` exited 0, 35 PASS markers. Counts overlap. Both wrappers used synthetic loopback PostgreSQL 18.6, populated 21 through 35→36 and fresh 36. Catalog, historical rows, grants and repeat rejection verified. All temporary clusters removed. From backend, `node --test tests/ai-runtime-accounting.test.js tests/ai-runtime-integration.test.js tests/ai-engine.test.js` exited 0, 24 passed, zero failed or skipped. Comprehensive regression left to owner.
- B1-05 hosted role/owner validation and B1-06 retention/deletion policy are mandatory deployment gates. B1-07 generation-parameter fingerprinting remains for provider-contract hardening. B2 result persistence and atomic settlement await owner review. No hosted access or Git checkpoint changes.

## BC03-B2 — Atomic result persistence and recovery (2026-12-13)

Local schema 37 accepted after P01–P05 and Astra integrity corrections. Baseline `dbd8e5f`; final B2 checkpoint to be created by the owner. Hosted schema remains 35 (last verified). Migration `upgrade_36_to_37.sql` SHA-256: `F9CBC4AD92857789E52470D167B4D2E5253EB51AFDE8FF8CC54173B9CB964AD3` (accepted working-tree bytes).

- `ai_execution_results` stores one nonempty validated JSONB object per `usage_events.id`, with a 262144-byte JSONB text bound, creation timestamp, restrictive FK, RLS and revoked direct application-role access.
- `complete_ai_execution` atomically settles the original reservation and inserts the result under the B1 ownership fence. Identical replay is idempotent; conflicting result or receipt is rejected. `settle_claimed_ai` permits only failed/uncertain outcomes; successful completion requires the atomic RPC.
- `retrieve_ai_execution_result` binds workspace, Founder, operation, execution ID, workflow, prompt version, model and request hash. Historical executions without a result are not redispatched. Recovery validates exact BIGINT string identity, state, trace, receipt and workflow output. Contradictory responses fail closed.
- P05 corrected identity/state validation (B2-01), storage-compatible output validation with measured failed settlement (B2-02), and schema 37 replay verification (B2-03). Ambiguous acknowledgement does not authorize another inference or blind settlement.
- Owner acceptance: 178 backend tests, 177 passed, zero failed, one intentional hosted tenant integration skip; focused AI 76/76; syntax 134 files; OpenAPI passed. Disposable PostgreSQL 18.6 populated and fresh paths passed, including replay rejection, concurrent recovery, historical preservation and cleanup. Lost settlement acknowledgement recovered qualification with confirmed 30 tokens; deterministic invalid storage output retained measured usage without a result. Astra targeted tests: 57 passed, zero failed; JSONB text boundary 262144 accepted / 262145 rejected. These are recorded local results, not hosted certification.

B2-04 (duplicate follow-up business application) remains mandatory B3 scope. B3 must audit interruption points, bind execution to the intended business operation, reconcile qualification and initial/follow-up drafts exactly once, fence stale owners and revisions, and test concurrent application and lost acknowledgements. No automatic approval or send. Determine migration necessity after source audit. B4 consolidates cross-workflow acceptance.

Deployment gates remain: B1-05 hosted ownership/effective privileges; B1-06 private result retention, anonymization, deletion and backups; B1-07 configurable generation parameter fingerprinting before provider activation. Node 25.9.0 retained; Nanoid engine warning deferred. No hosted migration, paid inference or production activation authorized.

## BC03-B3-P02 local binding foundation

2026-12-13 · P01 accepted. Local implementation from clean main `d59f84c`, tag `checkpoint/bc03-b2-hardened-schema-37`. Hosted schema 35 was last reported by the owner. No hosted access, live traffic, dependency changes or Git checkpoint. P02 remains subject to owner review.

**Contract.** The only new table is `public.ai_business_applications`. The backend calls `prepare_ai_application(sid, actor, op, application_kind, workflow_name, version, model_name, request_hash, target, generation_settings, development, worker_token)` before a managed claim. The returned UUID identifies one immutable intent. Server-derived typed keys and the source digest complement the engine's prompt/schema fingerprint. Repeating the same intent returns its ID. Reject changed inputs, historical adoption and reassignment. RLS is enabled. Application roles have no direct table access. Only the two new public RPCs are executable by service_role among the new functions.

| Kind | Strict target fields | Operation key |
|---|---|---|
| fit | evaluationId, with a separate current worker token for job-linked intent | `fit:<evaluation>` |
| initial | batchId, itemIndex (one-based), evaluationId, contactId | `outreach:<batch>:<prospect>` |
| regenerate | outreachId, revisionId, requestId | `outreach-regenerate:<outreach>:<request>` |
| followup | sequenceId, stage, revisionId (nullable), requestId | `followup-draft:<sequence>:<request>` |

The existing B1 claim writes the execution fingerprint. Its new trigger binds the matching intent to that exact execution before the claim can commit and verifies the source again at dispatch. Failure rolls back the transaction. Reclaim rotates ownership without replacing the binding. `read_ai_application(sid, actor, application_id, op, execution_id)` with no execution ID reads metadata only. With the exact ID it retrieves B2's authoritative result under the stored identity without a reservation, dispatch or settlement. The accounting adapter keeps BIGINT IDs as decimal text. Suspended workspaces are blocked. Unapplied result retrieval requires current entitlement. Unknown and uncertain outcomes confer no application permission.

**Lock review.** B1 locks workspace, owner and operation first. Subscription activation and cancellation, email accounting and delivery RPCs also lock the workspace first. Discovery and follow-up claimers can independently lock their job or sequence. Target checks hold those rows during binding and dispatch. Reply observations can lock the sequence first and release an unsent mail reservation through the ledger. The generation path excludes sequences with a send reservation and does not acquire that mail reservation. P06 must repeat contention checks for actual application transactions, including both trigger orderings. No global deadlock guarantee follows from the P02 cases.

**Transitional boundary.** The shared engine's internal application option is opt-in. No HTTP route, consumer, worker, scoring or allowance behavior changed. Registered fits, initial batch targets and operation-tagged follow-up writes reject the existing receipt-only writers. Existing B1/B2 operations without intent still run. There is no public mark-applied RPC and the guard allows only intent to bound. P03–P05 must enable each bound-to-applied transition only inside the authoritative consumer transaction, return the original committed effect on replay, and verify exact stored content or deterministic derivation. P04 must register all batch items atomically before processing and support explicit initial regeneration. P05 must close B2-04 for both stages. P06 must close unregistered generation paths and review direct service DML, including untagged revisions, approval/sequence changes and source deletion. Retention implications of restrictive FKs remain subject to B1-06. P07 consolidated regression and P08 diagrams remain pending.

**Files.** New `backend/supabase/upgrade_37_to_38.sql` and `backend/tests/ai-applications.sql`. Updated canonical `01_schema.sql`, runtime `accounting.js` and `engine.js`, core readiness, verification wrapper, `ai-ownership.mjs`, `ai-runtime-integration.test.js`, readiness and version checks in `core-readiness.test.js`, `ai-execution-results.sql`, `discovery-db.mjs`, `qualification-concurrency.mjs`, `qualification-e2e.mjs`, `qualification-integrity.sql`, `qualification-tenants.sql` and `subscription-lifecycle.sql`, plus this history and the implementation plan.

**Evidence.** Migration SHA-256 `4118B1AF4F1933DF9EEEA7541230FAD3C37B7D386B331235EEF13ABCFD03B888` on Windows CRLF bytes. Canonical suffix identical (26,236 bytes), previous canonical content preserved, historical migration files through 37 unchanged. Nine changed JS/MJS syntax checks, PowerShell parsing and Git whitespace passed. Node 25.9.0, npm 11.12.1, local PostgreSQL 18.6. From backend with fixture credentials, dotenv disabled and DB integration off, the initial focused run passed 102 tests. The expanded command below passed 123 with zero failures and zero skips (exit 0). Counts overlap.

```powershell
node --test tests/ai-runtime-accounting.test.js tests/ai-runtime-integration.test.js tests/ai-engine.test.js tests/ai-runtime-fit.test.js tests/ai-runtime-contract.test.js tests/outreach-runtime.test.js tests/core-readiness.test.js tests/ai-runtime-qualification.test.js tests/discovery-worker.test.js tests/outreach-email.test.js tests/followup-worker.test.js tests/followups.test.js tests/ai-runtime-engine.test.js tests/ai-runtime-observability.test.js tests/ai-runtime-provider.test.js
```

From repository root with the guarded disposable loopback wrapper:

- `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly` initially failed (exit 1, psql 3) on a missing dollar-quote delimiter in the new SQL. Corrected both files. Rerun exited 0 with 79 PASS markers, including both installation paths, original discovery, draft, follow-up, delivery reservation, OAuth and reconciliation controls.
- `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -OwnershipOnly` passed with 134 PASS markers before the additional lock tests. The final run exited 0 with 140 PASS markers on populated upgrade and fresh installation combined. These are overlapping verification markers, not unit test totals. Both schema 37 and 38 replay guards rejected repeats. Catalog, historical usage, private B2 results and pending claims survived. No historical binding was created. Every run, including the failed first attempt, stopped its server and reported no temporary cluster directory remaining.
- Independent PostgreSQL sessions verified actual blocking by PID. Example pairs below are upgrade then fresh. Same intent succeeded twice with one record (39040/26488, 22280/460). Binding gave claimed/duplicate (43712/29660, 39248/12060). Worker replacement first denied dispatch (29456/10348, 30428/3640). Dispatch first allowed one marker (36564/35184, 41504/21764). Intent preceded synthetic reservation (36908/42740, 12108/40900), a reply stopped binding and released the unsent reservation (15420/27392, 29992/30304), and trial cancellation blocked binding (40436/25012, 19060/13664). No provider or mail dispatch was performed.
- Full regression, OpenAPI consolidation, hosted role verification, production acceptance and front-end builds were outside P02. Retain B1-05 through B1-07, the Nanoid warning and all existing release gates. Stop for owner review before P03.

## BC03-B3-P03 qualification recovery

2026-12-13 · Local work on main at `d59f84c` with the uncommitted P02 foundation. Verified the incoming migration against P02's recorded hash. The unreleased schema 38 now includes P03. SHA-256 `50CEDBEAE8FB874B9D9A09CBB2AC99B30F18AB79F82AB750ECBD78D39E789D82` (47,978 bytes, CRLF). Canonical suffix byte-identical. Historical migrations through 37 unchanged.

- Qualification registers the immutable evaluation target with the engine before claim. The binding includes the Founder, operation, job/item composite key, prospect, observation, ICP revision and snapshots. The original request key still fences dispatch. A replacement worker calls `recover_discovery_fit(sid,actor,jid,token)` using its current job lease. It needs no AI owner token, provider or original prompt. Pending, uncertain and unbound historical executions cannot authorize application.
- `apply_fit_application(sid,actor,eid,worker_token,execution_id,recovery_period default null)` rechecks identity, active entitlement, current lease, source digest, observation freshness and ICP approval. SQL derives the v1 score and evidence from the private B2 result. The evaluation is the existing source of item progress, lead status and contact eligibility. Its write, the BC-07 qualification unit when allowed, and the applied marker commit together. Replay returns the committed outcome. Service-role evaluation DML, unregistered fit claims, receipt-only publication and direct writes to `qualified:<prospect>` are denied. The legacy completion RPC remains for deterministic and failed outcomes.
- Automatic recovery never rolls into a new subscription. Explicit service recovery must supply the exact active period UUID and pass all other checks. The AI receipt stays in its original period. A qualification from a prior cycle still yields `REQUALIFICATION_POLICY_UNRESOLVED`. No new Founder controls or background retries. Suspended workspaces cannot recover.
- P03 edited `backend/supabase/{01_schema,upgrade_37_to_38}.sql`, `backend/src/ai/runtime/{engine,icp-fit,qualification}.js`, `backend/src/modules/prospects/services/discovery-worker.js`, `backend/tests/{ai-engine,ai-runtime-qualification}.test.js`, `backend/tests/{ai-ownership,discovery-db,qualification-concurrency,qualification-e2e}.mjs`, `backend/tests/{ai-applications,qualification-integrity,qualification-tenants}.sql`, this history and the implementation plan. Both untracked files originated in P02.

**Local verification.** Node v25.9.0. Same 15-file focused Node command as P02 above with fixture-only settings. First run 121 passed and two failed when the lost-acknowledgement test doubles lacked intent and binding RPCs. Updated the doubles and asserted the new identifier-only contract and measured settlement. Final 123 passed, zero failures or skips. Syntax passed on 14 changed JS/MJS files, PowerShell wrapper parsed and Git whitespace passed. The first rollback harness could match an echoed SQL statement on a syntax error. Discarded that assertion, corrected dollar quoting and required the actual PostgreSQL marker fault in stderr before checking rollback.

Final guarded loopback PostgreSQL 18.6 runs from the repository root, populated upgrades and fresh installation combined. PASS markers overlap across wrappers.

- `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -OwnershipOnly` exited 0 with 150 PASS markers. Independent sessions blocked on the same effect (upgrade PIDs 35920/27316 and 39836/27404, fresh 7676/42608 and 25792/20156). Both returned qualified with one unit, one evaluation, one marker and unchanged AI accounting. Injected marker failure rolled back the evaluation and allowance. Stale lease, conflicting execution ID, altered observation, expired observation, stale ICP, receipt-only publication, direct mutations and foreign tenant were rejected. Trial cancellation, explicit renewal, prior-cycle hold, expired historical replay, scores 0/69.99/70/100, lost settlement and lost application acknowledgements passed. Timeout stayed uncertain with no qualification charge.
- `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly` exited 0 with 79 PASS markers. A synthetic engine committed a result before simulated interruption. An independently claimed lease recovered score 95 with one qualification event and selected the next item with no inference or Hunter transport available. Existing discovery, contact and email fixtures passed.
- Catalog, historical accounting, pending claims, private B2 results and prior evaluations survived. Replay guards rejected repeated migrations. Temporary servers stopped and directories were removed. No hosted operations, paid calls, real email, environment, dependency or Git checkpoint changes. Consolidated regression remains at P07/B4. Hosted roles, owner/privilege checks, retention, cross-consumer review, calibration and deployment remain open. Stop for P03 review before P04.

## BC03-B3-P04 initial draft recovery

2026-12-13 · Verified main `d59f84c`, Node v25.9.0 and incoming P03 checksum `50CEDBEAE8FB874B9D9A09CBB2AC99B30F18AB79F82AB750ECBD78D39E789D82`. Extended the existing local 37→38 migration. SHA-256 `0DEA353FD6F1B70C93602218F0E07BF7BFC9D6E26FD6D0661BEA5316F85A5B1C` (69,975 bytes, CRLF). Canonical suffix identical and prior schema prefix preserved.

**B3-04, B3-05, B3-06 and initial B3-10.** The explicit generate action previews server-built inputs, computes the active prompt/schema fingerprints, then registers the entire ordered selection atomically via `outreach_generation` before inference. Reuse the same request UUID, ordered evaluation/contact IDs and settings. Different selections and settings conflict. Historical batches cannot be adopted. Replays return committed revision IDs, resume eligible unstarted work and hold uncertain dispatches. The latter still need reconciliation. A confirmed execution needs no inference provider or owner token to apply. An explicit retry after renewal rechecks the exact new period and leaves AI usage unchanged.

`apply_outreach_application` takes identity and execution references only. It checks current ownership, entitlement, original source, ICP, contact, restrictions and draft revision. It derives the revision from the private B2 result, updates outreach, records the effect ID and refreshes batch progress in the same transaction. The existing review RPC no longer accepts create. Stage-zero writes are guarded. The explicit regenerate action on `POST /api/outreach/revisions` takes outreachId, revisionId and requestId, reuses the revision's settings, and creates an unapproved revision. No generation action approves, queues, reserves delivery or sends. A stale request cannot supersede an edit or approval. The current Founder controls retain an opaque key in session storage under a request digest for same-tab retries. No generation on page load. A different tab or lost client storage requires the original request key to resume.

**P04 files.** Updated `backend/supabase/{01_schema,upgrade_37_to_38}.sql`, `backend/src/ai/runtime/{engine,outreach}.js`, `backend/src/modules/outreach/{services/batches,routes/index}.js`, `backend/docs/openapi.json`, `frontend/src/pages/Outreach.jsx`, `backend/tests/{ai-applications.sql,discovery-db.mjs,email-db.mjs,outreach-email.test.js,qualification-concurrency.mjs}` and both development records. Added `backend/tests/ai-outreach-applications.mjs`. Existing P02/P03 working files retained.

**Verification.** Same fixture-only Node command as P02 with `tests/openapi.test.js` added. 124 passed, zero failures/skips. Earlier 123-test subset overlaps. `node scripts/validate-openapi.js` passed. Syntax passed on 20 changed/new backend JS/MJS files. Git whitespace checks passed, including separate checks on untracked files. Frontend Vite production build via `build({envDir:false,build:{write:false}})` passed, 1,872 modules. No manual browser or live service verification.

An intermediate ownership run used an earlier installed migration with a newly expanded renewal assertion on the fresh path. The expected period UUID was undefined. Discarded that mixed run (exit 1, cleanup passed). Final runs below used the same migration and fixtures throughout. PASS markers include overlapping checks across the two disposable PostgreSQL 18.6 installations.

- `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -OwnershipOnly` exited 0 with 160 PASS markers. Actual blocked sessions registered one batch (upgrade 2388/38940, fresh 28172/32056) and recovered one revision (21948/37052, 38168/33832). The second session saw the same committed effect. Confirmed all-or-nothing registration, conflicting selection rejection, cross-tenant denial, expiry, rollback on injected marker fault, one remaining inference in a two-item interrupted batch, stale edit/approval rejection, explicit renewal, ledger equality and uncertain hold.
- `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly` exited 0 with 81 PASS markers. Real runtime with synthetic adapters verified lost settlement and application acknowledgements, provider-free regeneration recovery after interruption, manual edits, exact approval, no automatic delivery and existing discovery/email behavior.
- Populated upgrade and fresh installation passed. Original catalog, accounting history, B2 results and P03 protections retained. Repeat migration refused. Both servers stopped and temporary directories were removed. No hosted or live operations, credential changes, dependencies or Git checkpoints. Consolidated regression remains at P07/B4. Hosted privilege checks, retention, P06 mutation review and deployment remain open. Stop for owner review before P05.

### BC03-B3-P05 candidate — durable follow-up generation

The follow-up route now loads a server-owned request, registers intent before dispatch, and uses the existing outreach engine and private result ledger. The follow-up-specific application RPC rechecks current source and entitlement, writes the exact stored body into a new unapproved revision, and marks the application applied in one transaction. Exact request replay reads the committed revision without a provider. Renewal recovery uses the current period only for authorization, not accounting. Legacy receipt-only generation is rejected. The runtime rejects follow-up bodies above 10,000 characters rather than truncating them. Schema remains 38.

### BC03-B3-P05 corrective acceptance — 2026-12-13

- A01/A05. The Founder queue scopes a tab-local request UUID to workspace, Founder, sequence, stage, revision and lifecycle epoch. An explicit retry after a lost settlement response and unavailable recovery read reused the request across a simulated reload. Both database paths showed one fixture inference, one measured seven-token receipt and one unapproved applied revision. No provider construction during retry.
- A02/A03. Pause fences older intents including those without a first draft. Resume retains editable contents and copies approved history into a new unapproved revision. Gmail refresh/rotation preserves the source identity. Disconnect or explicit replacement, even with the same address, changes it. Applied history remains readable.
- A04. Before correction, both tenant and global uncommitted suppression writes allowed application in independent sessions on both installations. Schema 38 now uses the Hunter domain lock for direct suppression writes and discovery 451. Application tries the recipient and company domain locks without waiting in reverse order, requires READ COMMITTED and rechecks suppression. Contention requires retry of the same request. Both transaction orders and a rolled-back synthetic 451 passed.
- A06. Runtime and SQL checked the same 16 raw vectors for UTF-16 length, whitespace, controls, URL markers and evidence. Invalid runtime responses retained measured usage as failed.
- Local verification used Node v25.9.0, fixture configuration, 11 focused tests, 137 JavaScript syntax checks, OpenAPI structure and a Vite production build in memory without environment files. Backend regression had 190 passes, zero failures and one existing skip. Both -OwnershipOnly and -DiscoveryOnly passed populated 37 to 38 and fresh 38, catalog and historical accounting checks, replay rejection and temporary cluster cleanup.
- Migration SHA-256 E1FD6B3E7D082549C4A70D2C2611CBFC7C028DC031BD290571872ED4E47EA96A. Pending owner review. Retry persistence requires the original browser tab and available session storage. No live browser, hosted or provider acceptance. P06, hosted privileges and retention remain open.

## BC03 B3 and B4 local reliability closure

2026-12-13 · P05 checkpoint `cb69d3365c462a0e0d7219317ed30fedf99fb361` on main, tag `checkpoint/bc03-b3-p05-schema-38`. P06–P08 changes await owner checkpoint. The last verified hosted schema remains 35.

**P06.** Application-role writes could bypass follow-up review, workspace imports could claim generated provenance, and other workflows lacked the follow-up suppression lock. Schema 38 restricts draft revisions, sequence content, stage changes and authorization while preserving manual review, worker scheduling, observed stops and submitted-message advancement. Workspace imports discard supplied AI provenance. Fit and initial drafts share the domain lock with follow-ups. SQL trims ECMAScript whitespace, applies NFKC and uses Unicode lowercase for fit labels. [Implementation contract](architecture/lld/BC-03-ai-intelligence.md#16-schema-38-business-applications).

**P07/B4.** Local Node v25.9.0 and npm 11.12.1. Focused tests passed 56/56. Backend regression passed 191 of 192 with zero failures and one opt-in tenant repository integration skip. Syntax passed for 137 JS and three changed MJS files. OpenAPI structure passed. Frontend unchanged since the successful P05 production build. The disposable `verify-qualification.ps1` runs with `-OwnershipOnly` and `-DiscoveryOnly` exited 0 with 219 and 91 overlapping PASS markers. Populated and fresh paths preserved catalog, private results and historical accounting, rejected migration replay and cleaned up. Coverage included stale owners, uncertain execution holds, concurrent settlement, provider-free recovery, application rollback, expired and renewed entitlement, original-period costs, approval integrity, mailbox/reply changes and suppression races. Observed blocking proves the tested orderings only.

**P08 verification gap closed.** The conflicting-selection case ran first on the fresh installation. A temporary targeted runner reused the wrapper’s guarded loopback setup, populated fixtures, upgrade chain, catalog checks, replay checks and cleanup. It used the unchanged independent-session barrier from `qualification-concurrency.mjs` and registration portion of `ai-outreach-applications.mjs`. PostgreSQL 18.6 upgrade_test preserved the schema 37 receipts, pending claim and private results with zero backfill. Identical registration returned true/true (33636/31888). Session 25640 waited behind 30560 and rejected the reversed selection with the expected check violation. Assertions verified one batch, the two original ordered evaluation/contact pairs, two unbound intents and zero executions. Schema 38 replay was refused. The server stopped and its temporary directory was removed. No full regression rerun or external calls.

**Schema 38.** Final [37→38 migration](../backend/supabase/upgrade_37_to_38.sql) SHA-256 `E8D02017E500233FDBF2C60C542CE7D98966AEDFF3140F427B5DDB9C5565522D`. The canonical suffix matches byte for byte. [Database reference](architecture/database/README.md) records the matching fresh and populated catalog inventories. Earlier schema 38 hashes identify intermediate local drafts only.

**Boundary.** Local reliability verification is complete. Hosted ownership and effective privileges, collation compatibility, private data lifecycle and backups, parameter fingerprinting, provider cost and trace controls, calibration and live acceptance remain open. No hosted migration, production release or later stage is authorized.

## BC03 CDE local acceptance

2026-12-13 · Main at `0433887b3de93a506bfbb823fd035c94ea505258`, tag `checkpoint/bc03-b3-hardened-schema-38`. C/D/E remains uncommitted. [Schema 39 migration](../backend/supabase/upgrade_38_to_39.sql) SHA-256 `B9A769937B46EF82A24213B9DC5F8422C1EA94520951098D9C8E4F4CF3006607`. [Catalog and diagrams](architecture/database/README.md).

Prior consolidated run passed 209 of 210 tests with one intentional skip, 143 JS and 10 MJS syntax checks and OpenAPI validation. Ownership, discovery and email checks passed on both local paths after correcting the second-trial fixture and the old prompt-only fixture hash. Concurrent reservations admitted one of two ₹1,200 claims against ₹2,000. Synthetic failed usage settled ₹19, a delayed overrun ₹2,080 and recovered follow-up ₹22.50. No subscription values changed.

Independent review reproduced three boundary failures. The trial response now allowlists subscription fields, raw database error details are excluded and dispatch uses the hashed schema snapshot. Affected tests passed 112/112 after correction. Fresh and upgraded PostgreSQL catalogs matched. A synthetic ₹0.000003 receipt retained its exact amount, settled ₹0.01 under the ceiling fixture and blocked a competing full-cap email reservation. Independent PostgreSQL sessions raced a ₹1,200 AI claim against a ₹1,000 initial email reservation on a ₹2,000 cap. The email waited 3,900 ms on upgrade (32452/17492) and 3,854 ms on fresh (34856/27316), then returned SERVICE_LIMIT_REACHED in both cases. Clusters were removed. Prior full regression predates these corrections.

See [provider gates](architecture/lld/BC-03-ai-intelligence.md#17-schema-39-provider-contracts). Production pricing, model intelligence, live acceptance, hosted privileges, retention and deployment remain open. No F/G implementation.

## BC03 FG local MVP verification

2026-12-13 · Main at `7729ff5305f08b701fe41ae0f5ddcb759038d029`, tag `checkpoint/bc03-cde-schema-39`. No SQL, catalog, frontend, dependency or diagram changes. [Consumer contracts](architecture/lld/BC-03-ai-intelligence.md#18-local-mvp-consumer-integration). Owner checkpoint pending.

- F1 reused the authenticated job, snapshot, deterministic rubric and central runtime. Both installations recovered a settled fit on a replacement lease without another inference or qualified unit. Missing company type still blocks inference.
- F2 reproduced acceptance of a tabbed subject before SQL rejection. Runtime validation now checks header controls and raw lengths before trimming. Tests verify measured failed usage on invalid body, rationale, warnings and header. Batch registration, manual revision protection, conflicting selection and recovery checks passed.
- F3 extended the discovery fixture through both due stages on a submitted thread. Each used one 11-token receipt, applied one unapproved revision, replayed without provider access and required separate approval and send after editing.
- R01 production remains disabled. Require full framing and schema input-bound evidence before activation. R02 reproduced disclosure via an unexpected upstream 400 message and code. Only explicit application errors, safe readiness codes and mapped validation errors retain approved feedback. The origin guard now uses an explicit HTTP error.
- R03 [upgrade test](../backend/tests/ai-upgrade-compat.mjs) created five schema 38 states using the historical prompt/schema digest before the actual migration. Snapshot checks covered ledger, application and private result rows. Two retries preserved the applied revision and recovered one confirmed result. The uncertain operation stayed held. Two incompatible v2 plans remained pending without dispatch, hash replacement or another charge. Four ledger rows and two revisions remained.

**Local commands and outcomes.** In backend with fixture-only environment, `node scripts/check.js` passed 143 JS files, `node --check` passed all three changed MJS files and `node scripts/validate-openapi.js` passed. Focused runs passed 111/111 and 20/20 with overlaps. Initial `node --test tests/*.test.js` passed 212 of 213 before supplementary review. After shared error corrections the final run passed 214 of 215, zero failures, one existing opt-in tenant repository skip. Reused the accepted frontend build.

From the repository root, `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -OwnershipOnly` and `-DiscoveryOnly` exited 0 (232 and 100 PASS markers, overlapping). The first discovery attempt hit the intended private-table ACL. The assertion now uses the local owner while workflow RPCs retain service_role. A second attempt conflicted with an existing empty-application assertion. The final harness runs the historical cases on a separate local copy of the populated schema 38 database and preserves that assertion. All temporary clusters were stopped and removed.

Fresh and populated runs verified replay rejection, effective local roles, mutation guards, rollback, original-period costs, renewal, tenant isolation, suppression, mailbox and reply fences. Independent AI budget races returned claimed/service-limit on both paths. Reused mixed AI/email concurrency evidence from C/D/E because reservation SQL was unchanged. No general deadlock guarantee. Commercial values stay provisional. Hosted authorization, effective roles, collation, retention, live provider/trace approval, controlled live calibration, test-team measurements and final cross-module acceptance remain open.

## BC02 discovery verification handoff

2026-12-13 · Main at `6ad0f8ab8e1b43844d5e6deb52e1db733747f78b`, checkpoint `checkpoint/bc03-complete-schema-39`. Owner reports hosted schema 39 structurally matches 44 tables, 541 columns and 75 foreign keys. No hosted access. Local BC02 acceptance blocked. Preserve the uncommitted DIS-01 malformed-contact guard and test, all other changes and the backup stash.

**High severity, approval required.** In `backend/tests/discovery-db.mjs` the rollback-only 451 domain-change probe changes the prospect domain between Domain Search reservation and a synthetic removal receipt. Both upgrade_test and fresh_test printed requested `second.example` and suppressed `changed.invalid`. This diagnostic records the mismatch rather than asserting it, so the wrapper exit code does not certify suppression. The service-role fixture proves a permitted database write, not a Founder HTTP exploit. The existing unchanged-domain lock assertion passes. The effective `discovery_step` at `backend/supabase/01_schema.sql` line 2920 reads the mutable prospect instead of the dispatched domain. It may leave the removed domain visible across tenants and hide an unrelated domain.

**Proposed minimum fix, not authorized.** In a separately approved 39→40 migration replace the affected RPC branch using the exact workspace, job and pending prospect's protected discovery item observation that was checked at reservation. Require a verified match to the original operation. If that binding cannot be established, hold for reconciliation without guessing. Keep the suppression lock, original-period receipt, one settlement, invocation rights, search path and RLS unchanged. No catalog change, historical rewrite or retroactive suppression removal. A JavaScript read before the RPC cannot make this atomic. Convert the diagnostic to a strict assertion on the original domain and absence of the replacement after approval. Verify ordinary and changed-domain 451, cancellation, stale receipts, duplicate settlement and isolation on both paths. Review prior ambiguous records separately.

**Local changes.** DIS-02/03 preserve server authorization, exact snapshot, quantity and lease fencing. Added delayed 429 retry, rollback, empty results and receipt replay coverage. DIS-04/05 reject malformed filters and unusable provider text. DIS-06 reused accepted central fit and replacement-lease recovery. DIS-07 rejects malformed email before ranking. DIS-08 persists tab-scoped submission identity on ambiguous POST, updates progress feedback and corrects unsupported ICP input examples. DIS-09 keeps malformed credit values unknown and permits one identical receipt retry only on thrown transport errors. Five worker regressions failed before correction and passed afterward. See [local contracts](architecture/lld/BC-02-prospect-discovery.md#schema-39-discovery-implementation). DIS-10 remains open.

**Commands and evidence.** Use the isolated backend environment below. The initial discovery contract and worker tests passed 11/11. After corrections `node --test tests/discovery-*.test.js tests/hunter-discovery.test.js` passed 18/18. `node --test tests/app-import.test.js tests/ai-runtime-fit.test.js tests/ai-runtime-accounting.test.js tests/ai-runtime-integration.test.js` passed 41/41. Changed backend JS/MJS syntax and `node scripts/validate-openapi.js` passed. From frontend, `node --test tests/discovery.test.mjs tests/subscription-view.test.mjs` passed 6/6 and `npm run build` exited 0 with a chunk warning. Existing standalone `node tests/corrections.mjs`, `node tests/followup-regression.mjs` and `node tests/profile-regression.mjs` each exited 1 on CampaignApproval key, Outreach layout readiness and Settings mailbox placement respectively. No corresponding page changes.

From the repository root `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -DiscoveryOnly` and `-OwnershipOnly` exited 0 with 102 and 232 overlapping PASS markers. Ownership includes synthetic qualification E2E on both installations. Both clusters stopped and directories were removed. The mixed AI/email cap race is prior BC03 evidence. A dedicated simultaneous Hunter/AI/email race, live browser acceptance and complete backend regression remain outstanding.

**Offline continuation.** Plain `-IncludeE2E` exited 1 before setup because pnpm 12.23.0 could not resolve the repository pin 9.15.0 offline. Do not install or change versions. Added opt-in `-NodeChecks` to run the equivalent package scripts directly. Wrapper parsing passed, the combined mode has not been run. After approval and correction run the following in a new PowerShell process with no provider secrets. The wrapper sets its own loopback fixture variables, uses both database paths and finishes with the full regression.

```powershell
Set-Location 'C:\Users\navee\Downloads\Bluecode-OS'
$env:DOTENV_CONFIG_PATH='NUL'
$env:RUN_DB_INTEGRATION='false'
$env:SUPABASE_URL='https://fixture.invalid'
$env:SUPABASE_SERVICE_ROLE_KEY='test-only-key'
$env:JWT_SECRET='test-only-fixture-secret-with-at-least-32-chars'
$env:NODE_ENV='test'
$env:AI_OBSERVABILITY='disabled'
pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -IncludeE2E -NodeChecks
git -c core.whitespace=cr-at-eol diff --check
git status --short --branch
```

Live Hunter evidence coverage, exact taxonomy, Domain Search cost bounds, retention and historical reconciliation remain owner gates. Do not start BC04 acceptance until BC02 is accepted.

## BC02 DIS10 local acceptance candidate

2026-12-13 · Owner working tree at `6ad0f8a`. Schema 40 migration SHA-256 `4C30D66101D0EBBC34EB97964B0559941B31F808EB83480173388DEE8A42BFC0`. Hosted remains owner-reported 39.

- DIS09A: owner DiscoveryOnly run passed both installation paths, original-domain 451, historical unknown-domain hold and suppression lock. Focused 18/18, syntax 143, OpenAPI and cleanup passed.
- DIS09B: owner OwnershipOnly run passed six ordered Hunter/AI/email reservation races on each path, third contender denial, duplicate and ledger invariants. Tests cover reservation boundary, not universal deadlock freedom.
- DIS08: owner frontend utility tests 6/6 and build passed (existing chunk warning). Initial browser harness timed out after B03; corrected transport simulation passed B01–B12 with synthetic APIs. No live provider acceptance.
- DIS10: [schema reference](architecture/database/README.md) updated from SQL delta and prior catalog. Combined `-IncludeE2E -NodeChecks` regression and independent schema 40 catalog comparison pending. Existing standalone frontend failures remain open.

No production authorization. Live evidence, taxonomy, cost bounds, retention, historical reconciliation and hosted privileges remain gates.


## BC02 final local acceptance - schema 40

- DIS-01 through DIS-10D completed within the local MVP acceptance scope.
- Full backend regression: 221 tests, 220 passed, zero failures,
  one intentional skip.
- Focused AI regression: 99/99 passed (overlaps full regression).
- Founder frontend utility regression: 6/6 passed.
- Founder Chrome fixture acceptance: B01-B12 passed, including
  duplicate submission, lost response, reload, cancellation,
  persisted views and evaluation-scoped primary contact.
- Cross-provider accounting: all 12 ordered Hunter, AI and email
  reservation races passed across both disposable database paths.
- Populated upgrade and canonical fresh installation passed on
  PostgreSQL 18.6.
- HTTP 451 suppression uses the original dispatched domain.
  Historical operations without that identity remain held for
  reconciliation.
- Actual fresh schema 40 catalog: 44 public base tables,
  542 base-table columns and 75 foreign key constraints.
- hunter_requests.dispatched_domain is nullable text.
- immutable_hunter_dispatched_domain trigger is enabled.
- Both schema 40 editable diagrams contain dispatched_domain.
- All 143 JavaScript syntax checks, OpenAPI validation,
  migration integrity and Git whitespace checks passed.
- Temporary PostgreSQL instances were stopped and removed.
- Node v25.9.0 and npm 11.12.1 were preserved.

Acceptance: GO for BC02 local MVP functional acceptance.
Production activation and hosted migration remain separate gates.

Outstanding debt:
- Three pre-existing standalone frontend assertions remain failing:
  corrections.mjs, followup-regression.mjs and profile-regression.mjs.
- Main frontend bundle increased from 524.33 kB to 956.83 kB
  between observed builds; cause requires investigation.
- Live Hunter evidence, provider pricing, historical reconciliation,
  retention and hosted effective permissions require production review.
- Fresh catalog counts are verified; exhaustive structural equivalence
  between upgrade and fresh paths is not claimed.
- Browser acceptance uses synthetic API fixtures, not live providers.

Hosted schema remains 39 as last confirmed. No production activation,
real email submission or paid provider execution was performed
as part of this local acceptance.

## BC04 local acceptance — 2026-12-13

Baseline: 76d71986091540cbc13ab9d4f615a147638fb991 (BC02 schema 40).
OUT01–06: persistent batch request identity and immediate action guards;
case-insensitive duplicate recipient/evaluation validation; raw length and
Unicode/control safety for generated and manually edited content; exact initial
revision approval; strict Gmail receipt envelope, identifier and search matching.
OUT14A/B: rendered Outreach fixture tests and refresh-version fencing of stale
conversation records. Nine cumulative runtime/test paths; no SQL or dependency changes.

Owner-reported local evidence: 45/45 lifecycle tests, 99/99 focused AI tests,
220/221 full backend tests (one intentional tenant repository integration skip),
143 JavaScript syntax checks, OpenAPI validation, populated schema 21 to 40
upgrade and fresh schema 40 on disposable PostgreSQL 18.6, 12 ordered shared-budget
races, migration replay rejection and temporary cluster cleanup. Both database
paths passed immutable approval, concurrent send, uncertain receipt, original-period
accounting and one initial plus two separately authorized follow-ups.
OUT14B: 9/9 frontend unit tests, 8/8 Outreach and 12/12 Discovery browser
fixture scenarios, Vite 1874 modules, 5.10 seconds, main 524.95 kB (gzip 149.85 kB).
Focused suites overlap the full regression. Node v25.9.0 and npm 11.12.1 preserved.
Independent reconstruction reapplied all eight patches and passed three Outreach
unit tests, browser script syntax and tracked whitespace checks. No independent
full database or rendered browser rerun in the review environment.
Schema 40 migration SHA-256: 4C30D66101D0EBBC34EB97964B0559941B31F808EB83480173388DEE8A42BFC0.

GO for local checkpoint within tested scope; production HOLD. Ambiguous mutation
failure refresh and dedicated search-ID mismatch reconciliation integration coverage
remain open. Controlled live Gmail/AI, hosted permissions, provider pricing and
retention remain release gates. OUT13 Admin deferred. Three historical standalone
frontend assertion failures remain unresolved; do not count them as passes.
The earlier 956.83 kB bundle observation was not reproduced; cause unknown.
Existing chunk-size and line-ending warnings remain. Hosted schema last confirmed 39.
No real email submission, paid inference or hosted writes in this acceptance.
Planned tag: checkpoint/bc04-complete-schema-40; actual commit recorded by owner.
Next: BC05.

## BC05 local acceptance — 2026-12-14

FUP01–06 hardened request recovery, page action fencing, manual text validation, schedule validation, incoming classification and uncertain Gmail acknowledgements. FUP07–08 owner logs report 37 accounting tests, 99 AI tests, 226 of 227 backend tests passing (one intentional tenant repository skip), 145 syntax checks, OpenAPI and both disposable PostgreSQL 18.6 schema 40 installation paths passing. Six ordered shared-budget races passed on each path. FUP09 rendered fixtures passed 10 follow-up and 8 Outreach scenarios; frontend unit tests passed 9/9. Schema and dependencies unchanged.

Local acceptance only: live Gmail, hosted privileges, paid inference, cross-module Founder acceptance and production activation remain open. Ambiguous mutation refresh and cross-tab behaviour require further integration review. Legacy standalone frontend assertions and intermittent bundle size variation remain unresolved.

## BC06 final review preparation — 2026-12-14

Baseline 41b6faa9d45e1b1838e59a8a30590898c6749b69; 32 cumulative paths before final review. Owner reports 9/9 analytics unit tests, 7/7 rendered fixture scenarios, three-page PDF and successful production build. Independent archive review verified 332 file hashes, schema 41 migration suffix, 19 focused tests, 151 backend JavaScript syntax checks and OpenAPI structure. Final patch clarifies current-URL booking evidence and permits opt-in retention of synthetic PDF evidence. Final cumulative regression and visual PDF inspection remain pending. No hosted operations, schema or dependency changes in this final patch. Production HOLD; Codex cross-module audit follows local acceptance.

## AUD-01 and AUD-02 local verification

2026-12-14 · Based on `5bb02b6`. Schema 42 extends schema 41 without editing past migrations. The independent HTTP 400 probe previously produced a generic retry on both passes. It now reports paused with retry disabled and one provider attempt. A committed failure survives lost acknowledgement without Gmail lookup. The guarded transition preserves the zero-unit failed receipt on its original period and allows cancellation or resume with fresh approval. The scheduler still emits due with a future inspection time. A shared computed field now distinguishes that state from leases, backoff, outstanding authorization and stopped work.

Local synthetic verification passed 18 worker tests, 39 focused backend checks including those worker tests, 151 syntax checks, OpenAPI validation and production build. Cumulative results were 240 backend passes, one intentionally skipped tenant integration test, 18 frontend unit passes and 12 discovery, 8 outreach, 12 follow-up and 7 analytics browser passes. Total 297 passed, zero failed. Two new rendered checks cover review eligibility and failed-send controls. The original URL truncation reproduction remains unchanged. No hosted or live provider verification.

The final DiscoveryOnly / NodeChecks wrapper passed both populated and canonical fresh installations, including schema 42 replay rejection, catalog and accounting preservation, expired lease denial, failed claim recovery and agreement across queue, dashboard and pipeline using scheduler output and a second workspace. PostgreSQL stopped and the cluster directory was removed. Migration SHA-256 `72E510908A1E04899CE40B0285AC0A19A6FC35D945425DEEA7B73341BBB62776`. Hosted PostgREST and live Gmail remain gated.

## Phase 10A.1 — Local Founder launch and browser verification

2026-12-14 · Based on fbe9bb490a08df2feaff1d57695d997beeca45c2. Prioritized owner inspection before production preparation. See [launch and stop instructions](BLUECODE_IMPLEMENTATION_PLAN.md#phase-10a1--founder-integration-readiness).

- Historical launcher builds used alternate application ports due to conflicts. The current launcher requires Express 4000 and Vite 5173 and retains PostgREST 54042. The existing database services were left alone. A separate PostgreSQL 17 container has no published database port. Added the missing official PostgREST v12.2.12 image. A development entry point strips the Supabase gateway prefix, signs a local service token and restricts outbound fetch destinations. No provider credentials, project environment files or dependency installations are required.
- Initial dependency detection treated a CSS package as a JavaScript module and Windows returned multiple Node paths. The launcher now checks installed manifests and selects the first executable. Repeated full-page reloads exhausted the shared /auth/me budget. The isolated process now uses 120 auth requests per 15 minutes. Production limits are unchanged.
- Chrome used the actual frontend, real cookie authentication and the local Express API. Registration returned 201. Sign-in, logout, refresh and page reloads worked. The browser used the application's API client to save a synthetic startup and ICP, approve its exact revision, save a booking link, complete onboarding and activate the trial. Those writes still need form-by-form acceptance. Two synthetic workspaces, approved ICPs and trials persisted across restart. No discovery jobs or mail messages were created.
- Dashboard, startup, ICP builder/review, booking, Prospects, Leads, Decision Makers, Outreach, Follow-ups, Pipeline, Reports, Plans and Pricing, and Settings loaded. Empty queues and locked report states were expected. The final run had no unexpected application API failures or JavaScript exceptions. Expected signed-out requests returned 401. The isolated browser blocked Google Fonts and used fallback typography.
- Backend syntax 151 files, structural OpenAPI validation and 24 focused tests passed. Frontend unit tests 18 passed. The isolated production build passed with the known chunk warning. The cumulative suite was not repeated. Local readiness verified schema 42 and the four plans. Local browser coverage does not verify populated workflows, hosted Supabase, Ollama inference or delivery. No Phase 10A.2 work or production approval.


## 14 December 2026 · Founder MVP local verification and inventory

Base fbe9bb4, checkpoint/core-remediation-schema42. Unfinished website work was archived separately as BlueCode-Phase10A3-paused-fbe9bb4.zip. The research migration was never applied. No changes to hosted services or credentials. The existing local Vite listener was down and was restarted alone with the then-current launcher settings. The running Express process was left intact.

- Changed backend JavaScript syntax checks 20/20. Structural OpenAPI validation passed. Focused backend run 103 passed, then the expanded Founder providers suite 11 passed including one additional profile test (104 distinct across those two runs). Frontend unit tests 21 passed.
- Isolated Chrome acceptance using the existing test servers, across targeted builds on Node 25.9.0. Discovery 14, Outreach 8, Follow-ups 12, Analytics and Founder pages 10. No live provider transactions. The callback test verifies rejection of missing state only. A duplicate page import initially broke the build and the Due filter initially hid the ready-for-review label. Both were corrected and affected checks passed unchanged. Final Vite production build passed with a chunk size warning. No cumulative backend regression run.
- New UI coverage includes setup, settings, offering validation, ICP management, booking, billing, saved decision makers, exact recipient selection, local provider limits, navigation recommendations and follow-up status. Browser fixtures are separate from the Founder dataset. Live Gmail consent, authenticated draft generation, Langfuse delivery, paid retrieval and sending remain unverified in this batch.

### Uncommitted inventory including earlier Founder work

Tracked content changes

- `backend/scripts/` — `discovery-worker.js`
- `backend/src/` — `app.js`, `server.js`
- `backend/src/ai/runtime/` — `icp-fit.js`, `qualification.js`
- `backend/src/infrastructure/providers/gmail/` — `client.js`
- `backend/src/modules/followups/` — `routes.js`
- `backend/src/modules/founder/` — `profile.js`
- `backend/src/modules/icp/routes/` — `index.js`
- `backend/src/modules/outreach/services/` — `submission.js`
- `backend/src/modules/prospects/routes/` — `discovery.js`
- `backend/src/modules/prospects/services/` — `discovery-worker.js`
- `backend/tests/` — `ai-runtime-fit.test.js`, `ai-runtime-qualification.test.js`, `prospect-read.test.js`
- `docs/` — `BLUECODE_DEVELOPMENT_HISTORY.md`, `BLUECODE_IMPLEMENTATION_PLAN.md`
- `frontend/` — `vite.config.js`
- `frontend/src/` — `App.jsx`
- `frontend/src/components/` — `AppLayout.jsx`, `MailActivity.jsx`, `MailboxSettings.jsx`
- `frontend/src/context/` — `FounderContext.jsx`
- `frontend/src/lib/` — `discoveryProfiles.mjs`, `outreachRequest.mjs`, `profileFields.js`
- `frontend/src/pages/` — `Discovery.jsx`, `FollowUps.jsx`, `ICPBuilder.jsx`, `NextBestAction.jsx`, `Outreach.jsx`, `Pipeline.jsx`, `SettingsPage.jsx`, `StartupSetup.jsx`
- `frontend/tests/` — `analytics-browser.mjs`, `discovery-browser.mjs`, `discovery.test.mjs`, `outreach-request.test.mjs`

New files carried forward from Phase 10A.1 and 10A.2

- `Start-BlueCode-Dev.ps1`
- `backend/scripts/founder-dev.mjs`
- `backend/scripts/founder-providers.mjs`
- `backend/src/infrastructure/providers/hunter/criteria.js`
- `backend/src/infrastructure/providers/hunter/industries.js`
- `backend/tests/founder-providers.test.js`

Git status also flags backend/src/ai/runtime/workflows.js and backend/src/modules/integrations/routes/index.js without a content diff. No staging or checkpoint operations.


### Phase 10A.6 Patch 2 release notes - KI-001

Development only. Prospects > Evidence and score > Re-evaluate ICP Fit posts saved evidence identity, prior evaluation and current approved ICP revision to POST /prospects/:id/re-evaluate. Schema 43 begin_founder_fit appends a jobless evaluation with a reference to the original observation and unverified Founder citation. Existing BC03 execution and BC07 settlement apply. Threshold 70, provisional results only, no production final score. Retry the same saved input after an interruption. Unsupported targeting remains blocked. Live migration and manual acceptance pending.

## 2026-12-15 · Phase 10 RC1 Founder verification

Started at 88c212ffecd72750b82539bbe04ffd7070ed5767. The expected Gmail checkpoint tag was missing. The authorized pre-existing 31-file baseline was captured locally as 25354a27b0be6b5855178e29b30f995690d106b5. New work remains unstaged for review.

**Read-only local audit.** In bluecode-founder-pg42 / founder, schema 46, outreach 82018ec7-ef7d-4da5-9277-25891eaef4b3 used AI execution 5, batch 4dec0301-38b6-48a8-a6a7-f2aae08647ec. Confirmed result and applied revision 25a95dee-a0fc-45fb-a78c-cf35ad95c1df matched. The receipt recorded 461 input and 195 output tokens. The database trace ID matched the supplied Langfuse observation. Three earlier failed draft events remain separate.

The accepted initial was revision 2, 762f23b2-80ae-46f6-a352-d81cb04fac88. The stored Gmail message matched the approved subject, body and contact recipient. The approval preceded acceptance at 02:31:00.726546 UTC. The Gmail ID and thread ID were populated. The message ID matched the accounting claim and the sequence parent. The confirmed operation consumed one initial and one total unit at ₹0 verified direct cost. No pending or uncertain email reservation remained. The unique reply observation matched the provider ID of the reply at 02:31:34 UTC. The outreach and sequence were replied with no active lease, pending legacy reminder or due action. This verifies stored relationships without recontacting Google. The initial contacted company was explicitly sourced as an RC1 synthetic downstream fixture. Ten other companies had insufficient data.

**Corrections.** The actions view queries the existing owner-scoped overview and pipeline counts without loading activities or priority cards. Settings shows the existing subscription snapshot. Dashboard separates pilot contacts and replies from allowances. Pipeline routes ambiguous replies to review. Profile, onboarding, billing and ICP writes check the verified owner and browser header. The email polling worker stops claiming new work after shutdown and interrupts its idle wait. No change to dispatch authority or settlement. Updated the example OAuth redirect, backup exclusions and API reference, including KI-001 and strict send contracts.

**Verification notes.** The first read-only inspection assumed JSON submission state and got PostgreSQL “operator does not exist: text ->> unknown”. The corrected audit read the text value. The first disposable discovery-only run exited 1 because Windows returned CRLF for two true results instead of LF. Only the probe line separator was normalized. The rerun exited 0 for upgrade and fresh installation, including duplicate incoming sync, released unclaimed reservations, held uncertain claims, duplicate late confirmations and stopped sequences at both stages. The focused backend set passed 26/26, Founder unit tests 24/24, and a synthetic SIGTERM during queue selection performed no send or further claim. The initial sandboxed headless browser timed out at Chrome startup. The isolated offline rerun passed all 10 checkpoints, including blocked and eligible reports, export failure recovery and three-page PDF cleanup. Vite reported a chunk above 500 kB. No hosted, real mailbox, provider or Admin operations were performed.

**Final gate.** From the repository root, `pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -NodeChecks -IncludeE2E` exited 0 without the live-provider switch. Backend regression 305 total, 304 passed, zero failed, one intentionally skipped external tenant helper (RUN_DB_INTEGRATION=false). Disposable tenant isolation tests ran independently. Overlapping checks included 165 JavaScript syntax files, 108 AI runtime tests, one app import, five readiness tests, one OpenAPI test and structural validation. OpenAPI validation and its contract test also passed separately after the final documentation refinements. PostgreSQL 18 populated upgrade and canonical fresh install both passed through schema 46, including protected catalog, permissions, concurrency, synthetic qualification scenarios, analytics, reply and allowance assertions. Wrapper output contained 274 PASS lines and 58 PASS notices, not independent test totals. Cleanup confirmed the temporary cluster directory was absent.

Founder `node --test frontend/tests/*.test.mjs` passed 24/24. The isolated analytics browser fixture and final production build both exited 0. The canonical build used the loopback API on port 4000 and produced a 533.93 kB main chunk (152.88 kB gzip). No Admin source changes in this phase. The app import smoke test confirmed Admin routes stay isolated. Git whitespace passed. Internal review may proceed. Full Founder release and Phase 11 remain on hold for the gates in the [implementation plan](BLUECODE_IMPLEMENTATION_PLAN.md).
