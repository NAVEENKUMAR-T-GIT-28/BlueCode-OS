# DB-01 — Final schema assessment

Baseline: `checkpoint/baseline-00` (user-reported commit a0eb5b2). Source: Bluecode-OS.zip. Assessment only; no SQL changes or hosted access. DB-02 through DB-05 remain pending.

## Inventory

Static inspection found 30 CREATE TABLE names, 6 CREATE VIEW names, 67 backend JavaScript source files and 199 literal `.from()` / `.rpc()` call sites. The companion CSV records object-level references with source line numbers. Dynamic table names, indirect helpers, SQL-internal dependencies and field-level references are not exhaustively resolved by this scan; zero literal references is not permission to delete a table.

| Table | CREATE line | Disposition |
|---|---:|---|
| startups | 13 | DB-02: retain and review |
| users | 27 | DB-02: retain and review |
| plans | 41 | DB-02: retain and review |
| subscriptions | 59 | DB-02: retain and review |
| usage_events | 70 | DB-02: retain and review |
| icps | 82 | DB-02: retain and review |
| prospects | 103 | DB-03: retain pending workflow dependency review |
| prospect_signals | 141 | DB-03: retain pending workflow dependency review |
| decision_makers | 156 | DB-03: retain pending workflow dependency review |
| outreach | 183 | DB-03: retain pending workflow dependency review |
| outreach_replies | 205 | DB-03: retain pending workflow dependency review |
| follow_ups | 222 | DB-03: retain pending workflow dependency review |
| email_events | 239 | DB-03: retain pending workflow dependency review |
| activities | 252 | DB-03: retain pending workflow dependency review |
| audit_events | 264 | DB-03: retain pending workflow dependency review |
| documents | 328 | DB-02: retain and review |
| legal_acceptances | 346 | DB-02: retain and review |
| mailbox_connections | 367 | DB-03: retain pending workflow dependency review |
| admin_users | 465 | Preserve; Admin deferred |
| admin_sessions | 479 | Preserve; Admin deferred |
| admin_audit_events | 491 | Preserve; Admin deferred |
| hunter_allowances | 516 | DB-03: retain pending workflow dependency review |
| hunter_requests | 521 | DB-03: retain pending workflow dependency review |
| hunter_suppressions | 526 | DB-03: retain pending workflow dependency review |
| campaign_templates | 599 | DB-03: retain pending workflow dependency review |
| campaign_deliveries | 604 | DB-03: retain pending workflow dependency review |
| campaign_senders | 630 | DB-03: retain pending workflow dependency review |
| mail_messages | 679 | DB-03: retain pending workflow dependency review |
| mail_observations | 699 | DB-03: retain pending workflow dependency review |
| followup_sequences | 753 | DB-03: retain pending workflow dependency review |

## Required schema decisions and implementation gates

| LLD | Existing evidence in canonical SQL | Target / package |
|---|---|---|
| BC-01 | register_startup_user inserts trialing subscription; founder_write_icp selects latest ICP; icps_one_active_idx restricts approval | DB-02: explicit claim, one preclaim ICP, session and OTP storage, revision-safe multi-ICP approval; preserve atomic four-document acceptance |
| BC-02 | hunter_save, hunter_charge, hunter_allowances, prospects.icp_id | DB-03: durable discovery job, tenant-domain uniqueness, ICP association and snapshot, qualified-only DM search, unique monthly consumption |
| BC-03 | reserve_ai_run accepts outreach.generate and mock/Ollama; usage_events.ai_run | DB-03: extend existing accounting and versioned evaluations; no invented trigger/buying/intent methodology |
| BC-04 | mail_messages has request_key and submission state; outreach and campaign_templates exist | DB-03: immutable approved revision, durable sequential dispatch, permanent tenant/domain restriction, mailbox/thread history; reuse existing delivery tables where sufficient |
| BC-05 | followup_sequences has stage, approved, first_body, final_body and send timestamps | DB-03: independent manual generation/approval/send for each stage; stop on human reply; no automatic generation/send |
| BC-06 | founder_counts, founder_pipeline_counts, founder_report, mail_observations | DB-03/04: preserve projections, correct actual acceptance timestamps and deduplication; no speculative analytics tables |
| BC-07 | subscriptions, billing_cycle_start, allowance_usage, usage_accounting | DB-02: once-only claim, calendar-month periods, one active entitlement, reservation/settlement and cost cap; no live PayU storage |

## DB-02 implementation contract

Retain startup as tenant root and one Founder per startup. Preserve profile and legal records. Introduce only necessary session and recovery challenge storage; persist digests, expiry and revocation, not raw secrets. Remove registration trial creation in coordination with registration API contract. Claim trial atomically after onboarding, retain claim history, reject repeated claim even after cancellation. Preserve historical subscriptions and plan snapshots as needed; no paid activation without future verified payment. Allow preclaim setup/ICP approval without granting provider access. Replace latest-only ICP assumptions deliberately, not just by dropping the unique index. Serialize entitlement changes and reservations per tenant; unknown cost is not zero. Preserve existing usage operation idempotency. Resolve calendar-month timezone and downgrade selection before finalizing related behavior.

## DB-03 implementation contract

Keep existing prospect, contact, message and follow-up records. Candidate additions (not yet physical commitments): discovery_jobs, prospect_icps, prospect_evaluations, outreach draft revisions and durable domain restrictions. Verify existing columns/constraints before introducing each. Provider retention must not erase durable consumption or outreach restriction. Reuse shared Gmail delivery and tracking. Preserve legacy campaign and workspace dependencies until callers are refactored.

## DB-04 / DB-05 gates

Review composite tenant FKs, RLS, service-role grants, function search paths, nonnegative constraints, indexes for actual queries, concurrency and retention. Consolidate the canonical fresh schema (currently contains historical transaction sections and repeated function definitions); keep old upgrades as historical reference only until verified unused. Reference seed contains exactly four plan rows and no customer inserts. Validate a disposable PostgreSQL/Supabase-compatible fresh installation, schema version, seed idempotency, tenant isolation, registration, trial claim, usage races and workflow contracts. Do not execute against hosted DB. Do not remove existing upgrade scripts in DB-01.

## Validation and limitations

ZIP CRC verified; static inventory and literal call-site scan executed. No PostgreSQL or PowerShell executable was found on PATH. No SQL execution, full field-level audit, application tests or Windows patch runtime test performed. The CSV is a starting dependency index, not a complete SQL dependency graph. DB-02 must inspect affected field-level callers and SQL functions before editing. No database or application code changes in this package.

## Source fingerprints (SHA256)

- `backend/supabase/01_schema.sql`: `688058067bb3037e048c60c6f7c42ff85cd2624946dc0a673ea328acd45f0ee3`
- `backend/supabase/02_seed.sql`: `ad099068f59cc2c8d0d11c0be052143a23b40a90dc644c2bc352d781b8c777bd`
- `docs/architecture/HLD.md`: `c498c64a678ea74bbd341ea3acccf6db43cf10daaaf335d48eba146187fbf4e7`
- `docs/architecture/lld/BC-01-identity-onboarding.md`: `b49bca18d55bd96ce9f4d2f25cc25acde0bffd2c7e2fb6e5f8d71ab055d775a8`
- `docs/architecture/lld/BC-02-prospect-discovery.md`: `7f19de35ccd1bb5c820bebcd52d0438935109cb91e432bb13551ccb7fb7108b3`
- `docs/architecture/lld/BC-03-ai-intelligence.md`: `35a9823946d24046d3cfe534ed75cbde3a228d3306dffe236c74d6cd89522cfb`
- `docs/architecture/lld/BC-04-personalized-outreach.md`: `44ca998ec3e89f652f09570e09206648f4e11ce8684871570f0c75b9b463234d`
- `docs/architecture/lld/BC-05-followup-reply-management.md`: `2701ee91cf91a444461b039c039ae1d9cf32c4680a783394df5ff170b7e940c4`
- `docs/architecture/lld/BC-06-tracking-analytics.md`: `41d0d0dc6c099088b94d58119e629e3f2cccd9709ac0c60dc16eb20864b927e8`
- `docs/architecture/lld/BC-07-subscription-billing-management.md`: `67953761f1f83640992276a6283fe08e641bde4aae25d69c23c1d719d7085b68`
