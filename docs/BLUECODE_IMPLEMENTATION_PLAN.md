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

## Phase 10A.1 — Founder integration readiness

2026-12-14 · Local readiness verified on schema 42. The owner will exercise the real Founder application before production preparation. Use synthetic information only. From the repository root run the following with PowerShell 7.4+, Node 25.9.0, npm 11.12.1, existing dependencies and Docker Desktop in Linux container mode (desktop-linux context).

```powershell
pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1
# When finished
pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -Stop
```

The launcher checks for postgres:17 and postgrest/postgrest:v12.2.12 locally. If missing, use the image-specific pull command displayed by the script. It initializes only its own newly created database using the canonical SQL and reference plans. Existing databases must already be schema 42. No hosted migration or automatic upgrade. Keep the bluecode-founder-pg42 container and its Docker storage to preserve accounts. The stop command targets the recorded Node process IDs and start times and the labeled development containers. Restarting rotates local keys. Sign in again if needed.

Open http://127.0.0.1:5173/login in the separate Chrome profile. Choose Create account, use a disposable address and a unique test password, review the four agreements, then complete setup, ICP review and a test HTTPS booking link. Use the trial only in the synthetic workspace. Express health and readiness are at http://127.0.0.1:4000/api/health and http://127.0.0.1:4000/api/ready. Use 127.0.0.1 consistently for cookies and CORS. Use -NoBrowser to start without opening Chrome.

VITE_USE_MOCK=false. Local PostgREST serves the database without a hosted gateway. Express owns authentication and sessions. Gmail, SMTP, Hunter, observability and workers are disabled. No fabricated successes. The BC03 mock requires injected test fixtures, so AI is disabled by default. To opt into the existing local Ollama runtime after stopping, add -Ollama (127.0.0.1:11400, qwen3:4b). This does not enable delivery or discovery.

**Next, Phase 10A.2** — verify the complete registration, validation, logout, refresh, onboarding, ICP approval, edit and stale-revision workflows through the forms. Check interrupted onboarding, returning sessions and cross-workspace isolation. Progressively close AUD-04. Keep AUD-03, AUD-05, multi-sequence count consistency, hosted PostgREST compatibility, real Gmail verification, hardening, deployment and Admin deferred.


## Founder MVP · 14 December 2026 · local acceptance

**Implemented** on the schema 42 checkpoint, preserving Phase 10A.1 and 10A.2. BC01 validates product plus newline plus problem against BC03's 600-character input on edits. Settings supports both fields. Unrelated patches remain independent. BC02 displays the stored observation, missing fields and provisional fit status, and links Leads to saved current-role contacts. Outreach rechecks the exact contact and evaluation from the scoped projection before prefilling. Navigation never authorizes generation or submission. BC04 and BC05 retain existing revision approvals, recovery keys and explicit send controls. BC06 dashboard counts drive Next Best Action. BC07 remains the authority for allowance usage. No new endpoint, database change or price change.

**Verified locally** on the existing development database. Schema 42, no research table, 10 prospect units consumed, zero reserved, 390 remaining, no lease or pending operation on the partial job. The local Hunter grant is spent. The founder-facing provider cap is separate from the 25-unit reservation ceiling. Browser fixture checks and build evidence are recorded in development history.

**Blocked for live verification**. All ten immutable observations lack industry, location, headcount, company type and description. The saved offering is 773 characters. The 317-character mandatory narrative exceeds the 200-character label contract, and the current rubric cannot prove a free-text company restriction or score a combined size label. Search filters do not establish company facts. Keep insufficient_data and null final scores. Fit-only threshold remains 70. Editing the offering is a Founder decision and does not replace saved snapshots. A trustworthy observation source and a supported evaluation contract are needed before reconsidering these records. Do not rerun discovery or authorize contact credits to repair missing evidence.

**Next manual steps**. In Settings review the combined length and connect Gmail personally. In Prospects inspect Evidence and score. Once eligible data and an authorized contact are available, verify Leads → Decision Makers → Prepare outreach → Generate drafts → preview, edit, approve. Check stored usage, trace and restored revision. Keep delivery blocked until verified cost and explicit test recipient approval. Only then verify delivery, sequence timing, replies and analytics. Restarting the managed stack regenerates local service credentials, so leave restart to the owner. The current Vite session uses the new UI. The new server-side profile check loads on the next backend start.

**Deferred**. Standalone paid lookups, campaign scheduling without a live Founder contract, research, advanced intelligence, production scoring, Admin, PayU and release work remain outside this acceptance.


### Phase 10A.6 Patch 2 release notes - KI-001

Development only. Prospects > Evidence and score > Re-evaluate ICP Fit posts saved evidence identity, prior evaluation and current approved ICP revision to POST /prospects/:id/re-evaluate. Schema 43 begin_founder_fit appends a jobless evaluation with a reference to the original observation and unverified Founder citation. Existing BC03 execution and BC07 settlement apply. Threshold 70, provisional results only, no production final score. Retry the same saved input after an interruption. Unsupported targeting remains blocked. Live migration and manual acceptance pending.

#### Internal RC1 cutover (KI-001)

1. Require successful populated and fresh disposable verification. Pause hosted writes. Hosted preflight on December 14 found version 39, four expected plans and zero prospects, evaluations and usage events. No confirmed restore point. The owner accepted that risk for internal data only. The ten local prospects stay on the separate local database.
2. In the configured Supabase project's SQL Editor check `select public.bluecode_schema_version();` before and after each file. Run each complete transaction separately in order. Stop on any error or unexpected version and inspect the last committed version before resuming. Never replay committed steps, initialize, seed or reset this project.
   1. [39 → 40](../backend/supabase/upgrade_39_to_40.sql)
   2. [40 → 41](../backend/supabase/upgrade_40_to_41.sql)
   3. [41 → 42](../backend/supabase/upgrade_41_to_42.sql)
   4. [42 → 43](../backend/supabase/upgrade_42_to_43.sql)
3. Expect version 43, unchanged counts, execute permission only for service_role among the three API roles, and no direct snapshot permission for any of them.

```sql
select public.bluecode_schema_version(), (select count(*) from public.prospects) prospects,
  (select count(*) from public.prospect_evaluations) evaluations,
  (select count(*) from public.usage_events) usage_events;
select r, has_function_privilege(r,'public.begin_founder_fit(uuid,uuid,uuid,uuid,uuid,timestamptz,text,boolean)','EXECUTE') as recovery,
  has_function_privilege(r,'public.reserve_fit_snapshot(uuid,uuid,uuid,uuid,uuid,text,uuid,timestamptz,text)','EXECUTE') as direct_snapshot
from unnest(array['anon','authenticated','service_role']) as roles(r);
```

4. From the repository root run `pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -HostedRC`. This uses the existing Founder UI with a separate Chrome profile, server-only hosted credentials and local Ollama and Langfuse. Keep the profile separate because cookies can span ports. Check http://127.0.0.1:4000/api/ready for schema, plans, available Ollama and configured Langfuse. Hunter, Gmail, delivery and background workers stay off. Sign in at http://127.0.0.1:5173/login using a hosted test account. Verify navigation, saved profile, ICP, allowance and actual lists after refresh. Empty data cannot demonstrate re-evaluation. Do not seed or generate records to claim acceptance.
5. Stop only RC1 with `pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -HostedRC -Stop`. Local development and HostedRC share application ports and run one at a time. Stop local development with `pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -Stop` before switching to HostedRC. Both use frontend 5173 and API 4000. Keep separate browser profiles and database state. A port conflict aborts startup. Inspect the reported PID and stop only a service you own. See [Google redirect registration](../frontend/MAIL_SETUP.md). A code rollback cannot undo a committed database migration.

### Phase 10A.8 — Controlled decision-maker discovery (offline acceptance)

The [43 to 44 migration](../backend/supabase/upgrade_43_to_44.sql) extends Hunter audit rows and reuses BC07 reservations, the original discovery item and BC03 qualification history. The canonical schema includes it once. Development source now requires 44. Do not restart schema 43 RC1 from this source or migrate without release approval.

- HostedRC defaults to locked. The separate `-AllowHunterDM` switch excludes company search, Gmail connect and delivery. Only a Founder click on **Leads → Find Decision Makers** submits `POST /api/prospects/{id}/decision-makers` with `evaluationId`. No standalone legacy lookup.
- The controlled grant covers one personal Domain Search on podiumsys.com, limit 10, one provider credit maximum. The existing ranker persists at most three eligible contacts. Only exact approved Founder, CEO and HR Manager roles qualify. No Finder, Verification, enrichment, pagination, automatic retry or sending.
- Activation requires a valid backend Hunter key, the existing Hunter lock set to false and explicit approval of all four server-only fields. Set `HUNTER_DM_CREDIT_UNIT` to the measured provider unit, `HUNTER_DM_INR_PER_CREDIT` to the verified positive INR rate, `HUNTER_DM_MAX_INR` to the approved positive one-credit INR ceiling (two decimal places maximum), and `HUNTER_DM_PRICING_APPROVED` to true only after approval. No rate or ceiling has been approved. A free-plan balance supplies neither.
- The reservation is the durable dispatch boundary. Losing its acknowledgment holds the operation. Never delete it, reissue a ticket or rerun the provider request. Settlement requires the original ticket. Missing credit measurements or unit, excess credits, an unrepresentable INR amount or ambiguous response hold the reservation for reconciliation. Preserve provider evidence. A confirmed response settles one DM unit in its original period even if eligibility subsequently expires, without storing stale contacts. HTTP 451 suppresses the reserved domain.
- No live acceptance yet. After approval verify the exact credit receipt and one BC07 settlement, the contact projection and an unchanged prospect balance before moving to Outreach.

**Phase 10A.8 file inventory** (excludes previously pending RC1 edits)

- New: `backend/supabase/upgrade_43_to_44.sql`, `backend/src/modules/prospects/services/controlled-dm.js`, `backend/tests/controlled-dm-db.mjs`, `backend/tests/controlled-dm.test.js`.
- Launcher and database: `Start-BlueCode-Dev.ps1`, `backend/scripts/founder-dev.mjs`, `backend/scripts/founder-providers.mjs`, `backend/scripts/verify-qualification.ps1`, `backend/supabase/01_schema.sql`, `backend/src/core/readiness.js`.
- API and tests: `backend/src/modules/prospects/routes/discovery.js`, `backend/src/modules/prospects/services/discovery-worker.js`, `backend/docs/openapi.json`, `backend/tests/core-readiness.test.js`, `backend/tests/openapi.test.js`.
- Schema assertions and disposable runner: `backend/tests/ai-applications.sql`, `backend/tests/ai-execution-results.sql`, `backend/tests/analytics-projections.sql`, `backend/tests/discovery-db.mjs`, `backend/tests/qualification-concurrency.mjs`, `backend/tests/qualification-e2e.mjs`, `backend/tests/qualification-integrity.sql`, `backend/tests/qualification-tenants.sql`, `backend/tests/subscription-lifecycle.sql`.
- Founder and documentation: `frontend/src/pages/Discovery.jsx`, `frontend/src/lib/discoveryProfiles.mjs`, `frontend/tests/discovery.test.mjs`, `docs/BLUECODE_IMPLEMENTATION_PLAN.md`.

Offline evidence: 20 focused tests passed. Both disposable installation paths passed all six DM cases each, including concurrent reserve and receipt, and cleaned up. Historical accounting and catalog checks passed. Backend cumulative run had 274 passes, one inventory mismatch and one skip. The updated inventory test passed individually with cookie, CSRF and strict request assertions. Frontend 22 passed, build and OpenAPI structural checks passed. No live requests or deployment.

### Phase 10A.8 shared Hunter capacity — schema 45

[Upgrade 44 → 45](../backend/supabase/upgrade_44_to_45.sql) installs one account-wide pool independent of BC07 billing periods. The customer limits remain Trial 200, Starter 100, Growth 200 and Pro 400 DM searches. Trial receives Growth resources at the existing trial price. Discover does not draw a credit.

- Schema 45 starts **closed**. The owner opens a period only after checking the actual account statement. No dates, verified balance or automatic reset are inferred from the free plan, environment, server time, application startup or a customer renewal. A period is valid from its inclusive start until its exclusive expiry. An expired or absent period blocks new Domain Search reservations and leaves old receipts settleable.
- Available credits equal the greater of zero and the current capacity minus verified opening consumption, spending attributed to this period and **all** unresolved holds. Previously settled periods do not consume new credits. Late settlement updates the original reservation and BC07 period. Do not count a pending charge twice in the opening figure. Resolve any uncertainty in the statement before renewal.
- BC07 reserves one DM unit and the INR bound against the eligible plan, and one global credit in the same transaction. No provider dispatch on exhaustion. Zero-credit definitive failure releases the slot. A verified charged response spends its credit even on failure. Unknown or conflicting receipts remain held for owner reconciliation. Preserve the original operation, measured receipt and subscription period. Do not retry dispatch or clear holds based on elapsed time.
- Proposed internal valuation only: `HUNTER_DM_INR_PER_CREDIT=2.50`, `HUNTER_DM_MAX_INR=2.50`. Keep `HUNTER_DM_PRICING_APPROVED=false`, the provider credit unit unset and the provider locked until verified. The one-request Podium permission is still separate. No customer plan price or allowance changes.

#### Provider period configuration and renewal

Run only as the owning SQL role. Before each opening, drain new lookups and verify the exact provider timestamps with timezone, allocated integer credits (50 only if confirmed), integer credits already consumed including outside activity and a non-secret statement reference. Include pre-migration spending within the opening interval. Do not enter a remaining balance as capacity. There is no automatic refill if the period expires while an operator is offline.

Use bound parameters in this order. Keep one UUID and the exact inputs for retries of the same opening.

```sql
select public.renew_hunter_period(
  $1::uuid, $2::timestamptz, $3::timestamptz,
  $4::integer, $5::integer, $6::text
);
```

The function returns `opened` or `duplicate`. New openings must cover the database clock and may not overlap prior periods. A replay of an old UUID never moves the active pointer. Changed terms for the same UUID fail. The immutable `hunter_credit_periods` rows record terms, evidence reference, time, effective role and login role. Audit the opening and confirm headroom before authorizing dispatch. Never edit period history, move the pointer manually or delete a pending reservation.

```sql
select p.period_id, p.starts_at, p.expires_at, p.capacity, p.opening_consumed,
       p.verification_ref, p.recorded_by, p.login_role, p.recorded_at,
       case when clock_timestamp() >= p.starts_at and clock_timestamp() < p.expires_at
         then greatest(0, p.capacity - p.opening_consumed -
           (select count(*) from public.hunter_credit_reservations r
             where r.state = 'held' or (r.state = 'spent' and r.period_id = p.period_id)))
         else 0 end as available
from public.hunter_credit_pool b
left join public.hunter_credit_periods p on p.period_id = b.current_period;
```

### RC1 controlled Domain Search — schema 46

Apply [45 → 46](../backend/supabase/upgrade_45_to_46.sql) separately after review. Installation never settles an existing hold. The ticket, exact approved roles, domain, tenant, suppression checks and one-dispatch limit remain in force.

[Hunter v2](https://hunter.io/api-documentation/v2) distinguishes the returned `data.emails.length` from `meta.results` (possibly a lower bound). `dm_result` records `returned`, `available`, `approximate` and eligible linked `count` (up to three). The [1–10 email tariff](https://help.hunter.io/en/articles/1970956-hunter-api) bounds a page at one credit. A repeat can be free. A measured compatible debit or zero settles using the reserved tariff. An exact empty page with zero total, including unsupported domains, establishes zero provider credits. A successful search still consumes one customer DM unit. Missing usage on a valid nonempty page preserves the filtered contacts under the original locks and leaves billing uncertain with both holds intact. Malformed or contradictory pages never create contacts. Do not retry.

**Operator procedure for a verified single debit only.** Independently match the dashboard entry, provider account, domain, timestamp, balance change and exact tenant operation. Preserve a unique non-secret evidence reference. As migration owner, bind the following parameters in a transaction. Check the resulting usage, provider reservation, and `hunter_dm_reconciliations` row before commit. Roll back discrepancies. Never invoke via an API role.

```sql
select public.reconcile_hunter_dm_debit(
  $1::uuid, $2::text, $3::text, $4::timestamptz,
  $5::text, $6::integer, $7::integer
); -- workspace, operation key, domain, exact requested_at, evidence reference, before, after
```

Identical evidence returns `duplicate`. Conflicts abort. The operation moves held → spent in its original provider period and settles the existing BC07 row at its locked internal valuation. Incremental subscription expenditure is separate. The operator record preserves the original result and hash. Prior responses have no recoverable contact payload in these tables. `RESPONSE_UNAVAILABLE` means billing alone was recovered. Unverified or zero-debit historical cases stay held pending independent review.

## Phase 10A.9–10B · RC1 local acceptance · 2026-12-15

Baseline 25354a27b0be6b5855178e29b30f995690d106b5 on main. The expected checkpoint/rc1-gmail-reply-verified tag was absent. The local checkpoint commit captures the previously accepted work. No new tag or deployment. Schema 46 remains unchanged.

| Area | Evidence and decision |
|---|---|
| BC04 and BC07 | Read-only audit linked the sole accepted message to the owner's approved revision 2, distinct from AI revision 1. Subject, body, recipient, sender mailbox, claim, tenant and operation key matched. The prior inbox observation and original recipient authorization are owner evidence. No independent comparison against a retained launcher allowlist was possible. |
| BC05 | One unique reply, sequence stopped, no outstanding send revision, pending legacy follow-up or lease. No F1/F2 units used. Both disposable paths test duplicated sync and reply arrival before claim, during a lease and after a claim. Late confirmation settles an uncertain claim once. |
| Dashboard and usage | Local totals are 11 saved companies, one current qualified fixture, one fixture contact, one submitted initial and one replying company. Distinct historical contacts and replies now appear in pilot progress. Charged counts differ from saved rows. Trial remaining prospects 390/400, qualified 200/200, DM 200/200, initial 199/200, F1 and F2 each 200/200, total 599/600. No email holds. |
| Next Best Action | Owner dashboard actions view uses active entitlement, pipeline stages and actionable due counts. Positive replies lead to conversation review. A saved score alone never recommends contact. |
| Pipeline and Analytics | Interested 1, actionable follow-ups 0. Unknown replies lead to review. Workspace totals remain separate from filtered pages. Fit rate is over scored evaluations, not all discovered companies. Meeting confirmation is unavailable. |
| Reports | Half-open server trial window. In-progress trial and monthly reports remain locked. Offline browser verified eligible trial export and recovery. Paid cycle, historical booking changes, unavailable drafts and provider retention remain BC06 limitations. |
| Account settings | Reuses scoped profile and subscription data, mailbox status and guarded disconnect. Browser fixture reviewed profile, subscription and Gmail state. Verified mailbox was not disconnected. |
| 10B | Exact origin plus browser header and session owner enforced on profile, ICP and subscription mutations. Analytics requires owner. Stop new queue work on shutdown. Exclude secret backups and key files. Canonical local callback http://127.0.0.1:5173/oauth/gmail/callback. Ports remain 5173/4000, separate preview 5172, mock 4199 and Admin 5174. |

**Release boundary.** Local fixture-backed acceptance is separate from production. Keep mandatory Founder approval, provider locks and uncertain holds. V1 weights are 30% industry, 20% geography, 20% size, 10% type and 20% relevance in the runtime, SQL and BC03 LLD. Threshold 70. Unknown relevance remains unknown. No changes to KI-001, scoring, prompt versions or eligibility. Before wider release, resolve unsupported AI claims, duplicate CTA, abandoned OAuth cancellation, production qualification and paid reporting dependencies. Require separate authorization for real provider acceptance, historical repairs and Phase 11 integration. See [known issues](KNOWN_ISSUES.md) and [verification history](BLUECODE_DEVELOPMENT_HISTORY.md).

**Checkpoint review.** Keep both Founder release checkboxes open. The local delivery and positive reply verify downstream integration, but the synthetic downstream fixture cannot establish genuine discovery → qualification → contact acceptance. Confirm a real eligible observation and approved recipient through the Founder workflow only under future provider authorization. Hosted PostgREST, production cookie domains, public tracking, SMTP and provider terms require independent review. Phase 11 Admin stays on hold. The separate Next.js preview is unchanged.
