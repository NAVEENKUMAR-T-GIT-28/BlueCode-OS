# BlueCode OS — Master implementation plan

Updated: 2026-12-13 | Development branch: main | Hosted schema: 39 (owner-reported structure) | Local canonical schema: 39 (BC03 local MVP accepted)

## 1. Authority and working rules

Read [HLD](architecture/HLD.md) and the relevant BC-01–07 LLD in full before implementation. Owner-approved decisions supersede older requirements; document conflicts rather than inventing policy. [Development history](BLUECODE_DEVELOPMENT_HISTORY.md) preserves the complete previous plan, dated milestones, exact migration hashes, test evidence and checkpoints. [Database reference](architecture/database/README.md) contains explanatory diagrams; canonical SQL is `backend/supabase/01_schema.sql`.

Work in `C:\Users\navee\Downloads\Bluecode-OS` on main. Inspect Git status and actual source first. Preserve modular architecture, Founder UI, central AI runtime and entitlement/accounting, existing Gmail/Hunter transport and Admin isolation. Preserve deployed migrations and protected stash. Use fixtures and disposable databases; no secrets, hosted writes, live mail, paid calls, credential edits, commits, tags or pushes without appropriate owner approval. No automatic discovery or sending. Do not repeat passed tests solely to recreate evidence; run focused tests for changes and one consolidated regression per sprint. Record actual failures and skips. Stop for material unresolved decisions, not routine authorized steps.

## 2. Current checkpoint and acceptance boundary

- Current local checkpoint `6ad0f8a` (`checkpoint/bc03-complete-schema-39`) on main and stable-version, also the locally recorded origin/stable-version. Owner reports hosted schema 39 with 44 base tables, 541 columns and 75 foreign keys. Hosted grants, RLS and live behavior remain unverified here.
- Previous stable baseline `219b804` (`checkpoint/bc07-schema-35`). Local main, stable-version and origin/stable-version resolved to this commit at BC03-A entry. BC-07 core acceptance is limited to tested scope.
- Hosted schema 35: owner verified sequential migrations 33→34→35, service-only lifecycle RPC permissions, health and readiness (Supabase connected, schema current, plans verified).
- BC-07 checkpoint evidence includes 152 tests, 151 passed, zero failed, one intentional tenant repository integration skip, syntax 131, OpenAPI structural validation, frontend helper tests 3/3 and build passed. Disposable populated and fresh database paths passed lifecycle, accounting and recovery tests.
- Founder navigation/empty states and live Gmail OAuth persistence verified. Live email submission, refresh/revocation, worker, populated reports and full release acceptance remain open.
- Protected stash: `backup-before-sprint-3a2-20261212-181809`. Admin and PayU on hold.

## 3. Roadmap (remaining work, not a restart)

| Phase | Scope | Current status | Closure target |
|---|---|---|---|
| 00 | Baseline | Recorded | checkpoint/baseline-00 |
| 01 | Database foundation | Schema 35 installed; workflow-specific gates remain | checkpoint/db-final |
| 02 | Backend core | Active; final contract/security integration open | checkpoint/backend-core |
| 03 | BC-01 identity/onboarding | Core registration/session/onboarding and live recovery accepted; release hardening open | checkpoint/bc-01 |
| 04 | BC-07 subscriptions | Core lifecycle/accounting/frontend accepted; PayU and release gates deferred | checkpoint/bc-07 |
| 05 | BC-03 AI | Local MVP accepted at `6ad0f8a`. Production and cross-module acceptance remain open | checkpoint/bc03-complete-schema-39 |
| 06 | BC-02 discovery | Local fixture integration implemented; live Hunter open | checkpoint/bc-02 |
| 07 | BC-04 outreach | Local email implementation accepted; live gates open | checkpoint/bc-04 |
| 08 | BC-05 follow-ups/replies | Local implementation accepted; live worker gates open | checkpoint/bc-05 |
| 09 | BC-06 analytics | TRK06A–D owner acceptance reported; final regression and visual PDF review pending | checkpoint/bc-06 |
| 10 | Founder integration | Full end-to-end and release gate open | checkpoint/founder-final |
| 11 | Admin | HOLD | Not assigned |

Closure tags are targets, not claims that tags exist. Execute remaining work in the original phase order; already implemented later-phase work is retained.

## 4. Completed core milestones and remaining gates

BC-01 REG-03: hosted schema 33, live OTP receipt, verification, reset and new login accepted. Deferred: old password rejection and live old-session revocation evidence, deterministic lock-wait tests, timing calibration, automatic cleanup scheduling, auth limiter isolation, sanitized SMTP diagnostics and recovery UI polish. Zod advisory remains a release blocker.

BC-07 A–D: lifecycle, accounting, Founder subscription UI, disposable database tests, regression and hosted readiness accepted within tested scope. Paid activation is internal only; payment verification remains future PayU work. UTC calendar-month periods, renewal after expiry, immediate trial cancellation, paid cancellation at period end, no automatic renewal/conversion or proration. Historical usage retained. Schema 34 adds unique payment reference; schema 35 protects reservation identity and corrects allowance projection and timestamp handling.

## 5. Subsequent work and exit criteria

### BC-07 — deferred acceptance
- [ ] Live cancellation, expired-account restrictions, populated usage, concurrent paid activation and cross-consumer concurrency acceptance; review legacy Admin compatibility and ICP downgrade policy. PayU and Admin remain on hold.
- [ ] Verify durable reconciliation for unresolved reservations across consumers and full API contract documentation. No duplicate accounting or public payment bypass.

### BC-03 — AI intelligence
- [x] BC03-A local audit and consolidation. [Consumer inventory and test evidence](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-a-runtime-audit) cover the shared adapter contract, usage validation, schema 35 provider restriction and per-attempt trace correlation. Focused 94/94, regression 158 passed, zero failed, one opt-in skip.
- [x] BC03-B1 local ownership contract on the usage reservation. [B1 evidence and limitations](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b1-durable-execution-ownership) include both disposable schema 36 installation paths and 104 focused passes. Hosted migration pending.
- [x] BC03-B1 integrity correction on unreleased schema 36. See [B1-01 through B1-04 evidence](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b1-integrity-correction). Checkpoint `011a573` is the pre-correction baseline. Use the corrected checksum for review.
- [ ] Mandatory deployment gates remain open. B1-05 verify actual hosted owners, inherited grants and effective privileges. B1-06 approve historical retention, anonymization and deletion handling before deployment. B1-07 verified locally for the current adapters. Revalidate on provider contract changes.
- [x] BC03-B2 local acceptance: atomic result/receipt persistence, authorized recovery and P05 corrections. See [B2 evidence](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b2--atomic-result-persistence-and-recovery-2026-12-13). Checkpoint `d59f84c` tagged `checkpoint/bc03-b2-hardened-schema-37`.
- [x] B3-P01 audit accepted. Schema 38 and the entitlement policy below were authorized for local implementation.
- [x] B3-P02 accepted the [local binding foundation](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b3-p02-local-binding-foundation). Registered intents bind in the B1 claim transaction. Qualification, initial generation, regeneration and follow-ups use this foundation. See the [latest schema diagrams](architecture/database/README.md).
- [x] B3-P03 accepted [qualification recovery](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b3-p03-qualification-recovery). The replacement worker uses its own discovery lease. SQL applies the stored result, qualification usage and marker together. Automatic recovery stays in the original period. Explicit recovery requires the exact current period and fresh eligibility checks.
- [x] B3-P04 accepted [initial draft recovery](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b3-p04-initial-draft-recovery). All batch items register before dispatch. Explicit regeneration requires the current unapproved revision. Retry the same request key to resume. Generation cannot authorize delivery.
- [x] B3-P05 accepted at `cb69d33`. Follow-up request recovery, atomic revision application, lifecycle fencing and domain suppression serialization close B2-04. Generation grants no approval or delivery authority.
- [x] B3-P06 restricts direct writes and inherited receipt-only paths, extends suppression locks to fit and initial drafts, and aligns Unicode label matching. P07/B4 passed local regression, independent-session races and both installation paths. [Verification details](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b3-and-b4-local-reliability-closure).
- [x] P08 verified the populated conflicting-selection race and synchronized the [BC-03 contract](architecture/lld/BC-03-ai-intelligence.md#16-schema-38-business-applications), related LLDs and database reference. B3/B4 checkpoint `0433887`.
- [x] BC03-C/D/E local [verification evidence](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-cde-local-acceptance). Schema 39 shared financial cap, paired ICP controls, strict OpenAI and diagnostic LangSmith fixtures. All subscription values remain provisional until testing-team consumption is measured.
- [x] BC03-F verified the [consumer contracts](architecture/lld/BC-03-ai-intelligence.md#18-local-mvp-consumer-integration) for discovery fit, ordered initial outreach, explicit regeneration and both follow-up stages. Raw draft validation and error disclosure were corrected. Generic mock generation cannot enter managed applications.
- [x] BC03-G completed [local acceptance](BLUECODE_DEVELOPMENT_HISTORY.md#bc03-fg-local-mvp-verification) from C/D/E checkpoint `7729ff5`. The local MVP does not include production deployment or the separate consumer module gates.
- [ ] Before deployment inventory incompatible historical intents and uncertain receipts, approve resolution, verify hosted Unicode parity, run the opt-in tenant repository test and prove the model input bound covers the complete wire request.
- [ ] Close remaining AI-01–09 evidence: consumer eligibility, retention, evidence mapping and relevance calibration. Existing fit-only development threshold 70; no invented attributes or silent fallback. Earlier live controls both scored 80 with zero relevance; calibration remains open.
- [ ] Approve production model, rates, bounds, FX, rounding, reconciliation and trace privacy before controlled live verification. Preserve uncertain holds and prohibit blind retries. Production trigger, buying-signal, intent and final qualification (AI-10–12) deferred pending methodology. No paid calls without authorization.

### BC-02 — discovery
- [ ] **Local acceptance candidate.** Schema 40 suppression, cross-provider reservation races and Founder browser fixtures passed on the owner machine. [DIS-10 evidence](BLUECODE_DEVELOPMENT_HISTORY.md#bc02-dis10-local-acceptance-candidate). Consolidated regression and catalog comparison remain pending before checkpoint.
- [ ] Close DIS-01–10 remaining live Hunter mapping, licensing/expiry, cost and provider acceptance. Explicit approved ICP and quantity 25/50/100 capped by allowance; no automatic search or widening. Preserve server snapshot, workspace/domain dedup, provenance, unknown fields, job leases, tenant isolation and uncertain AI pause.
- [ ] Verify populated discovery → qualification → DM selection, up to three contacts and scoped primary selection; no automatic outreach. Retain existing local fixture passes.

### BC-04 — outreach
- [ ] Close OUT-01–14 live Gmail refresh/revocation, receipt reconciliation, provider pricing and pacing, populated draft/approval/send acceptance. Preserve immutable exact revision, explicit Founder send, max ten draft batch, one mailbox/workspace, sequential durable queue and permanent one sequence/domain. Never blindly resend uncertain submission.
- [ ] Owner acceptance of fail-closed operator revocation recovery; abandoned OAuth attempt usability improvement must preserve state guard. Inspect interrupted partial draft batches before explicit retry.

### BC-05 — follow-ups and replies
- [ ] Resolve production timing/pacing and worker deployment (`backend/scripts/email-worker.js` separate process). Verify live reply monitoring, same mailbox/recipient/thread, both explicit follow-up stages, final check and stop races. Dev delays 60 seconds each; production timing not approved.
- [ ] Genuine reply stops before classification; opt-out/permanent bounce stops; ambiguous sender/reply requires manual review; sync failure blocks send. No auto generation/send or third follow-up. No worker start against live data without approval.

### BC-06 — analytics and reports
- [ ] Verify populated dashboard/pipeline, dedup, eligible period history, pilot targets 50/25/15, seven-section reports/PDF and tenant isolation. Monthly reports locked pending verified paid cycle. Booking-link recognition may miss older configured URLs. No inferred meetings; Gmail accepted ≠ inbox delivered; open ≠ human engagement.

### Phase 10 — Founder release
- [ ] Complete actual end-to-end registration → onboarding → claim → discovery → fit → DM → draft → approval → Gmail acceptance → follow-ups/reply stop → tracking/report. Test negative paths, restart recovery, tenant isolation and unclaimed/expired/cancelled states.
- [ ] Close remaining Phase 01/02 database/security/contract gates with owning modules; verify hosted PostgREST and deployment settings, cookie domains, HTTPS tracking, SMTP and provider terms. Consolidated backend/DB/frontend/OpenAPI checks and Admin isolation smoke only. Distinguish local development acceptance from production release.

## 6. Protected business policies

| Plan | INR | Period | ICP | Prospects | Qualified | DM | Initial | F1 | F2 | Total email | Internal INR cap |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Trial | 0 | 15 days | 3 | 400 | 200 | 200 | 200 | 200 | 200 | 600 | 2000 |
| Starter | 5000 | Monthly | 1 | 200 | 100 | 100 | 100 | 100 | 100 | 300 | 1000 |
| Growth | 10000 | Monthly | 3 | 400 | 200 | 200 | 200 | 200 | 200 | 600 | 2000 |
| Pro | 15000 | Monthly | 10 | 800 | 400 | 400 | 400 | 400 | 400 | 1200 | 5000 |

One Founder each; internal costs/tokens Admin-only. Catalog immutable without approval. Manual conversation replies require active entitlement and total allowance only; incoming replies consume nothing. Initial/F1/F2 consume category and total. Settle once on Gmail acceptance; uncertain reservations retained. New follow-up uses current active period; late settlement original period. Gmail direct incremental zero cost only after verified project configuration (`GMAIL_VERIFIED_ZERO_COST_CLIENT_ID` matches `GOOGLE_CLIENT_ID`); unknown blocks dispatch. AI/infrastructure separate.

## 7. Documentation and checkpoint protocol

After each sprint update this plan's current status, remaining checkboxes and next task. Append dated implementation evidence to development history: scope, changed files, migration/hash, exact tests/results including failures/skips, decisions, blockers, commit/tag (actual hash in subsequent entry). Keep historical evidence intact. Update HLD/LLDs only for approved requirements changes; update Eraser sources and exports when schema changes, noting any pending regeneration. Review diff before commit; separately authorize hosted migration and stable promotion. Never run historical commands merely because they appear in the archive.

**Approved B3 recovery policy** — Allow authorized historical reads of committed effects without new generation eligibility. Suspended workspaces cannot recover or mutate. Require active entitlement and current eligibility for unapplied results. Renewal allows explicit, fully revalidated recovery only. Keep AI receipts and costs on the original period. Any new qualification unit uses the current eligible period under existing deduplication and cross-cycle restrictions. Hold uncertain executions for reconciliation.

**Next action** is the [BC02 verification handoff](BLUECODE_DEVELOPMENT_HISTORY.md#bc02-discovery-verification-handoff). BC01 and BC07 core and BC03 local MVP are accepted. BC02 is active. BC04, BC05 and BC06 retain implementation evidence with integration acceptance outstanding. BC08 Admin remains deferred. The HLD defines no BC09 module. Hosted structure alone does not close any production gate. Preserve provisional plan values until testing-team measurements are available.


## BC02 final acceptance checkpoint

BC02 local MVP functional acceptance: COMPLETE.

DIS-01 through DIS-10D passed within the agreed local acceptance scope.
Canonical schema 40 and its fresh database catalog are verified.
The complete acceptance evidence and remaining technical debt are
recorded in BLUECODE_DEVELOPMENT_HISTORY.md.

Checkpoint: checkpoint/bc02-complete-schema-40.

Next implementation package: BC04 personalized outreach acceptance.
Investigate the existing Outreach frontend assertions during BC04/BC05.
Retain the profile assertion and bundle-size investigation for
Founder integration.

Hosted schema 40 migration, stable-version promotion and production
activation remain separately controlled owner approval gates.

## BC04 local acceptance checkpoint

BC04 local MVP regression acceptance: GO within the tested fixture scope.
OUT01–06 corrections, OUT07–12 consolidated regression and OUT14A/B
browser acceptance passed. Schema 40 is unchanged. OUT13 Admin remains deferred.
See the BC04 acceptance entry in BLUECODE_DEVELOPMENT_HISTORY.md for evidence
and unresolved limitations. Next implementation package: BC05 follow-up automation.
Checkpoint tag planned: checkpoint/bc04-complete-schema-40 (owner approval required).
Stable promotion, hosted migration and production activation remain separate gates.

### BC05 local acceptance checkpoint

FUP01–09 owner verification passed; FUP10 records the local checkpoint. Next implementation package: BC06 tracking and analytics. Production and hosted schema promotion remain separately gated. See [development history](BLUECODE_DEVELOPMENT_HISTORY.md#bc05-local-acceptance--2026-12-14).

### BC06 final review handoff

TRK06A–D owner-reported acceptance includes seven rendered scenarios and actual PDF download. Final review clarifies current-URL booking evidence, retains unavailable historical metrics and requires cumulative local regression plus visual PDF inspection before checkpoint. Next: independent BC02/BC04/BC05/BC06 integration audit, then Founder release work. No production promotion authorized.

## AUD-01 and AUD-02 follow-up remediation

2026-12-14 · Local schema 42 changes await owner review. Apply `backend/supabase/upgrade_41_to_42.sql` only to schema 41 after deployment approval. The backend requires 42. Verify PostgREST recognizes the computed queue field before enabling the updated Founder page.

- AUD-01 replaces message-string matching with settled provider rejection handling. A verified SEND_FAILED pauses review and releases the stage key. Resume requires a new revision, approval and explicit send.
- AUD-02 uses the same database predicate for due queue filtering, Founder controls, dashboard and pipeline. A future inspection alone cannot hide an actionable reminder.
- Local cumulative verification passed 297 tests with one intentional integration skip. See [verification evidence](BLUECODE_DEVELOPMENT_HISTORY.md#aud-01-and-aud-02-local-verification). AUD-03 URL parsing, AUD-04 integrated workflow evidence and AUD-05 bundle size remain open. No hosted or production approval.
