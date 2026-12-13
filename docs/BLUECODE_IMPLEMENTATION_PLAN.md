# BlueCode OS — Master implementation plan

Updated: 2026-12-13 | Development branch: main | Hosted schema: 32

## 1. Authority and working rules

Read [HLD](architecture/HLD.md) and the relevant BC-01–07 LLD in full before implementation. Owner-approved decisions supersede older requirements; document conflicts rather than inventing policy. [Development history](BLUECODE_DEVELOPMENT_HISTORY.md) preserves the complete previous plan, dated milestones, exact migration hashes, test evidence and checkpoints. [Database reference](architecture/database/README.md) contains explanatory diagrams; canonical SQL is `backend/supabase/01_schema.sql`.

Work in `C:\Users\navee\Downloads\Bluecode-OS` on main. Inspect Git status and actual source first. Preserve modular architecture, Founder UI, central AI runtime and entitlement/accounting, existing Gmail/Hunter transport and Admin isolation. Preserve deployed migrations and protected stash. Use fixtures and disposable databases; no secrets, hosted writes, live mail, paid calls, credential edits, commits, tags or pushes without appropriate owner approval. No automatic discovery or sending. Do not repeat passed tests solely to recreate evidence; run focused tests for changes and one consolidated regression per sprint. Record actual failures and skips. Stop for material unresolved decisions, not routine authorized steps.

## 2. Current checkpoint and acceptance boundary

- Last verified functional commit: `cc1db25` / `checkpoint/email-local-schema-32`, promoted to GitHub stable-version. Later database documentation commit/synchronization hash is not supplied; inspect Git before edits.
- Hosted schema 32; local canonical schema 33 pending deployment. Owner applied migrations 25→32, verified versions, OAuth/RPC access, catalog and readiness. Backup waived for that rollout only.
- Local final regression: 141 total, 140 passed, 0 failed, 1 intentional DB integration skip; syntax 125, OpenAPI and frontend build passed. Disposable PostgreSQL fresh and populated paths verified within email scope.
- Founder navigation/empty states and live Gmail OAuth persistence verified. Live email submission, refresh/revocation, worker, populated reports and full release acceptance remain open.
- Protected stash: `backup-before-sprint-3a2-20261212-181809`. Admin and PayU on hold.

## 3. Roadmap (remaining work, not a restart)

| Phase | Scope | Current status | Closure target |
|---|---|---|---|
| 00 | Baseline | Recorded | checkpoint/baseline-00 |
| 01 | Database foundation | Schema 32 installed; workflow-specific gates remain | checkpoint/db-final |
| 02 | Backend core | Active; final contract/security integration open | checkpoint/backend-core |
| 03 | BC-01 identity/onboarding | Registration/session/onboarding implemented; recovery implemented; hardening and live acceptance open | checkpoint/bc-01 |
| 04 | BC-07 subscriptions | Trial, multi-ICP and accounting implemented; lifecycle closure open | checkpoint/bc-07 |
| 05 | BC-03 AI | Development runtime and qualification integrated; production and recovery open | checkpoint/bc-03 |
| 06 | BC-02 discovery | Local fixture integration implemented; live Hunter open | checkpoint/bc-02 |
| 07 | BC-04 outreach | Local email implementation accepted; live gates open | checkpoint/bc-04 |
| 08 | BC-05 follow-ups/replies | Local implementation accepted; live worker gates open | checkpoint/bc-05 |
| 09 | BC-06 analytics | Local projections and empty states verified; populated acceptance open | checkpoint/bc-06 |
| 10 | Founder integration | Full end-to-end and release gate open | checkpoint/founder-final |
| 11 | Admin | HOLD | Not assigned |

Closure tags are targets, not claims that tags exist. Execute remaining work in the original phase order; already implemented later-phase work is retained.

## 4. Immediate sprint — BC-01 REG-03

Core implementation and initial local acceptance passed: 149/150 regression tests (one intentional skip), both disposable database paths, frontend build. Remaining: hardening verification, deterministic lock-wait tests, timing calibration, cleanup scheduling, hosted migration and live acceptance. Zod advisory remains a separate release blocker.

- [ ] Inspect existing auth_challenges, auth routes, session revocation, frontend auth and SMTP configuration against BC-01.09. Reuse suitable code.
- [ ] Implement registered-email request → six-digit cryptographic OTP via platform Nodemailer SMTP → verification → single-use recovery authorization → password reset → login. Independent of Gmail and entitlement.
- [ ] Enforce keyed OTP digest, five-minute expiry, five attempts, 60-second resend cooldown, invalidate old OTP on resend, per-account/IP limits across challenges, generic non-enumerating responses and safe comparison. Recovery authorization digest only, five-minute expiry; atomic consumption, password update and all Founder session revocation. No auto-login or sensitive logs. TLS and safe SMTP failure handling.
- [ ] Preserve existing Founder design; integrate request, verify, resend and reset states; update active OpenAPI and env examples only.
- [ ] Add schema 33 only if required by inspected invariants; pair incremental migration with canonical SQL/readiness, verify both install paths and update database diagram references. Do not alter hosted DB.
- [ ] Test expiry, attempts, resend, unknown account, SMTP failure, concurrent consumption/reset, replay, session revocation, tenant isolation and unclaimed/expired recovery using synthetic fixtures. Run focused tests, final regression and frontend build. Record live SMTP as separate acceptance.
- [ ] Review remaining REG-01–09 legal manifest, registration atomicity, cookie/CSRF/session lifecycle, onboarding resume, booking URL, stale ICP approval and preclaim empty states. Close only missing evidence.

## 5. Subsequent work and exit criteria

### BC-07 — subscription and billing
- [ ] Reconcile SUB-01–05 lifecycle, cancellation/expiry, no overlap, once-only trial, history and paid-cycle boundaries. Resolve timezone, downgrade ICP selection and payment decisions before affected work. PayU disabled; no auto conversion/renewal or fake payment success.
- [ ] Verify remaining cross-consumer cap, period and late settlement cases; reuse atomic reserve/settle/release/reconcile, category AND total limits, unknown cost blocking. No duplicate accounting.

### BC-03 — AI intelligence
- [ ] Close remaining AI-01–09 evidence: consumer eligibility, retention, evidence mapping, relevance calibration, durable result recovery and safe interrupted execution. Existing fit-only development threshold 70; no invented attributes or silent fallback. Earlier live controls both scored 80 with zero relevance; calibration remains open.
- [ ] Validate production OpenAI/LangSmith contracts, model/pricing/FX/budgets, trace privacy, retries and provider failures with fixtures first. Production trigger, buying-signal, intent and final qualification (AI-10–12) deferred pending methodology. No paid calls without authorization.

### BC-02 — discovery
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

**Next action:** verify REG-03 hardening, checkpoint locally, obtain approval for hosted schema 33 and controlled SMTP/browser acceptance. No production release or Admin work authorized by this plan.
