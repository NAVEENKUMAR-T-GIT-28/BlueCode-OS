# BlueCode OS — BC-02 Low-Level Design
Version 1.0 — Finalized product design; technical verification pending.

## BC-02.01 — Discovery initiation
Manual discovery only from Prospects page. Select owned approved ICP and batch of 25, 50 or 100. Cap target by remaining allowance. Require completed onboarding, active subscription, budget and configured Hunter client. Create durable background job with tenant-scoped idempotency key. No discovery on page load, registration, approval or trial claim.

## BC-02.02 — ICP processing
Snapshot approved ICP and revision. Deterministically map industries, geography, size and company types to supported Hunter filters; use AI only when necessary and account for its cost. Buyer roles inform contact ranking; pain points and exclusions inform qualification. Validate mappings; never silently broaden criteria.

## BC-02.03 — Company discovery
Centralized backend Hunter Discover client, bounded pagination, persisted checkpoints. Stop at target, exhausted results, budget, expiry or request ceiling. Keep API key server-side. Recheck entitlement before each paid operation.

## BC-02.04 — Prospect processing
Normalize domains and deduplicate within tenant. Store actual name, domain, website, industry, size, location, description, source, discovery timestamp and provider expiry where available. Missing optional values remain null. Preserve manual records. Associate existing companies with additional ICPs without duplication.

## BC-02.05 — Decision makers
Persist companies first, then BC-03 qualification. Only explicitly qualified companies trigger Hunter Domain Search, subject to allowance. Pending, failed and unqualified results do not trigger searches. Rank by buyer role, designation, seniority, email availability and provider confidence. Store up to three relevant contacts and recommend one primary. Founder can override; no automatic outreach. Store names, role, department, seniority, email, confidence, verification status, LinkedIn URL, source and expiry where available. Confidence is not AI fit score. Honor suppressions.

## BC-02.06 — Database
Reuse startups, icps, prospects, decision_makers, prospect_signals, hunter_requests, hunter_allowances, hunter_suppressions, usage_events, plans, subscriptions and activities.

Proposed discovery_jobs fields: id, startup_id, icp_id, icp_snapshot, status, requested_count, effective_count, discovered_count, qualified_count, dm_search_count, idempotency_key, created_at, started_at, completed_at, updated_at, error_code, checkpoint, attempt_count, next_attempt_at, lease_owner, lease_expires_at.

Proposed prospect_icps fields: id, startup_id, prospect_id, icp_id, created_at, optional discovery_job_id. Unique tenant/prospect/ICP combination. Composite tenant foreign keys. One company can match multiple ICPs. BC-03 stores revision-specific qualification history. Enforce maximum three contacts and at most one primary transactionally. Review existing records non-destructively.

## BC-02.07 — Prospects page
Retain UI; add necessary approved ICP and batch selectors, manual discovery and actual job progress. Paginated persisted companies, search, filters and details. No provider calls on reads or refresh.

## BC-02.08 — Decision Makers page
Show persisted contacts, company, role, confidence and primary recommendation. Allow permitted selection changes. No sample records presented as real. Page-specific APIs; no global workspace fetch/autosave.

### Proposed API contracts
| Method | Route | Purpose |
|---|---|---|
| POST | /api/prospects/discover | Create job |
| GET | /api/prospects/discovery-jobs/:id | Progress |
| GET | /api/prospects | Paginated companies |
| GET | /api/prospects/:id | Company details |
| GET | /api/prospects/:id/decision-makers | Company contacts |
| GET | /api/decision-makers | Paginated contacts |
| PATCH | /api/decision-makers/:id | Contact preferences |

Create request: `{"icpId":"uuid","batchSize":50,"idempotencyKey":"uuid"}`.
HTTP 202 response: `{"jobId":"uuid","status":"queued","requestedCount":50,"effectiveCount":35}`.
Validate ownership server-side, use BC-01 cookie/CSRF protections, stable pagination and bounded page sizes. Reuse compatible existing routes.

## BC-02.09 — Usage and provider management
| Plan | Prospects | Qualified leads | DM searches | Shared API cap INR |
|---|---:|---:|---:|---:|
| Trial | 400 | 200 | 200 | 2000 |
| Starter | 200 | 100 | 100 | 1000 |
| Growth | 400 | 200 | 200 | 2000 |
| Pro | 800 | 400 | 400 | 5000 |

Read live plans. Distinguish product allowances, Hunter credits and actual costs. Count newly accepted unique prospects, accepted qualified leads and confirmed DM search operations; reconcile exact accounting with BC-07. Duplicate results may still cost provider credits. Three contacts do not imply three credits. Reserve usage and budget atomically before dispatch; settle actual outcomes and release unused reservations. Unknown cost is not zero. Pause if budget cannot be safely bounded.

Rate limits: honor Retry-After and bounded backoff. Invalid key/filter: stop and report sanitized error. Ambiguous timeout or persistence failure: reconcile durable operation records; never blindly replay paid requests. Exactly-once external dispatch depends on provider support. Expiry/cancellation stops new paid operations; settle in-flight work. Zero results are valid. Preserve committed partial results.

Reuse existing retention worker, provider expiry and suppression infrastructure. Verify licensing and retention terms before changing periods. Preserve manual data separately; review cascading deletion effects. No new accounting or archive subsystem.

## BC-02.10 — Integration and validation
Job lifecycle: queued → discovering → qualifying → finding_contacts → completed. Alternative states: partially_completed, paused, failed, cancelled. Durable worker leases and per-operation checkpoints must support restart recovery. Resume only after entitlement and approval checks; use original snapshot. Per-item durable work records may be necessary if existing request tracking is insufficient.

BC-01 supplies identity/ICP/entitlement. BC-03 supplies revision-specific qualification. BC-04 consumes selected company/contact. BC-06 consumes committed events; BC-07 owns subscription lifecycle; BC-08 Admin shows aggregate counts, requests, credits/cost where known, failures and retention health. No secrets or unnecessary private contact details in Admin.

### Implementation packages
DIS-01 audit; DIS-02 manual discovery/batches; DIS-03 durable jobs; DIS-04 filter mapping; DIS-05 normalization/persistence; DIS-06 BC-03 integration; DIS-07 contacts; DIS-08 frontend; DIS-09 accounting/retry/retention; DIS-10 Admin/regression.
DIS-06/07 depend on BC-03. Accounting and tenant safeguards must precede live paid dispatch.

### Acceptance criteria
- [ ] Explicit manual trigger only; 25/50/100 and remaining cap enforced.
- [ ] Owned approved ICP, active entitlement and immutable snapshot required.
- [ ] Valid provider mapping, pagination and truthful missing fields.
- [ ] Tenant-scoped deduplication and multiple ICP associations.
- [ ] Qualification precedes contact discovery; unqualified/failed never dispatch.
- [ ] Maximum three contacts, one primary recommendation.
- [ ] Concurrent reservations prevent quota overspend.
- [ ] Duplicate clicks and ambiguous outcomes do not cause blind redispatch.
- [ ] Restart recovery, partial results, expiry and zero results tested.
- [ ] Actual usage/cost and unknown cost reconcile.
- [ ] Retention and suppression verified.
- [ ] Persisted page data and accurate job progress; refresh makes no provider calls.
- [ ] Admin aggregates match committed records.
- [ ] Two-Founder isolation and existing Gmail regression pass.
- [ ] Fresh and populated database migration tests pass.

## Migration and release gates
Audit current repository and provider documentation first. Reuse compatible schema, add only necessary fields/tables. Transactional upgrade and matching canonical fresh schema; preserve existing records, RLS, grants and tenant constraints. Backfill only evidenced ICP relationships. Mock provider tests before controlled live calls. No hosted migration, commit or push without approval.

Open technical decisions: exact Hunter filters, credit semantics, licensing, retention, hosted deployment, retry bounds, contact ranking tie-breakers, API contracts and BC-03 scoring methodology. Proposed physical fields and routes require verification. Meeting scheduling, SES, payment gateway and outreach implementation are out of scope.

## Schema 38 qualification recovery

The [local BC-03 contract](BC-03-ai-intelligence.md#16-schema-38-business-applications) governs fit-only evaluation. Keep the original request key and exact workspace, Founder, job, item, prospect, observation, approved ICP revision and frozen criteria. Unknown company type stays unknown. Rubric v1 compares labels after ECMAScript trim, NFKC and Unicode lowercase. The pass threshold remains 70.

A replacement worker calls `recover_discovery_fit` with its current job lease. It may apply a confirmed result in its original active period without inference or the old execution token. Stopped jobs, stale leases, changed evidence, suppressed domains and mismatched ICP revisions fail closed. Uncertain or missing results stay on hold. An authorized historical replay returns the recorded outcome.

`apply_fit_application` derives the score from the protected result, updates the evaluation used by item progress and contact eligibility, consumes any permitted qualification unit and marks the application in one transaction. The legacy finish RPC handles deterministic and failed outcomes only. A stale jobless diagnostic publishes no score or supporting model evidence. See [renewal restrictions](BC-07-subscription-billing-management.md#schema-38-ai-accounting).

## Schema 39 qualification controls

The server snapshot binds the company description, approved criteria and Founder offering. The 30/20/20/10 deterministic components can yield 80 at zero relevance, above the unchanged threshold of 70. Relevance contributes up to 20. Missing company type stays unknown. Confirmed fit recovery uses the original execution under a valid lease. See [BC-03 provider contracts](BC-03-ai-intelligence.md#17-schema-39-provider-contracts).

## Schema 39 discovery implementation

The mounted Founder pages read page-specific data. Only Search Prospects submits a job. The tab retains a request UUID under a digest of workspace, Founder, ICP, approval revision and quantity until a matching acknowledgement arrives. Refresh reads persisted results and the latest job. Another submission requires a click. The server still owns the approval check, snapshot, remaining quantity and entitlement. The browser digest does not replace database revision checks.

`bootstrap/modules.js` mounts `prospects/routes/discovery.js`. The separate worker uses `discovery-worker.js` and the BC03 fit runtime. The historical `routes/index.js` and `services/discovery.js` path is outside this flow. Its Hunter test does not prove active job behavior. The contacts/find endpoint rejects legacy dispatch.

[Hunter Discover](https://hunter.io/api-documentation/v2/#discover) uses exact industry labels, a country code, a supported headcount range and an optional supported company type. No free-text widening or B2B inference. Pagination needs provider entitlement. A domain and organization alone do not establish type, headcount, industry, geography or description. Missing evidence can leave results unqualified. Live industry taxonomy and sufficient licensed evidence remain gates.

A known operation can retry a thrown receipt-write failure once using the identical lease, operation and payload. It must never resend the provider request. An unresolved dispatch remains held for reconciliation. Discover is documented free. Domain Search needs an approved bound and a measured cost policy before activation. Malformed credit measurements remain unknown. Personal emails must be valid before role matching and ranking. Unresolved ties may require Founder selection. Generation and sending remain separate.

The observation expiry check does not constitute a deletion policy. Obtain approval for retention, removal, anonymization and historical reconciliation. DIS-10 here covers verification and documentation only. Admin remains deferred.

## Schema 40 suppression identity

The reservation stores the dispatched domain in `hunter_requests.dispatched_domain`. The update guard rejects changes. HTTP 451 uses this identity rather than the mutable prospect domain. Historical null identity pauses or retains cancellation for reconciliation, without guessing a suppression target or assuming zero cost. No historical backfill. The owner verified changed-domain and unknown-domain cases on both disposable installation paths. See [DIS10 evidence](../../BLUECODE_DEVELOPMENT_HISTORY.md#bc02-dis10-local-acceptance-candidate).
