# BlueCode OS — BC-03 AI Intelligence & Prospect Qualification

**Version:** 0.1 | **Date:** 2026-12-12 | **Status:** Partial LLD / development baseline

**Repository destination:** `docs/architecture/lld/BC-03-ai-intelligence.md`

## 1. Scope and decision register

This specification captures the BC-03 design discussion, not an audit of implemented code. BC-01 supplies approved ICPs and tenant identity; BC-02 supplies persisted Hunter companies and discovery jobs; BC-04 consumes qualified prospect context; BC-05 consumes the shared AI engine for follow-ups and replies; BC-06 consumes actual metrics; BC-07 enforces entitlements; BC-08 provides operational oversight.

| Decision | Status |
|---|---|
| Development: Ollama and Langfuse token tracing | User specified |
| Production: OpenAI and LangSmith | User specified |
| ICP fit first; deeper analysis only for good fit | User specified |
| Triggers, buying signals, intent | Explicitly deferred to teammate |
| Hybrid deterministic and AI fit; 70 threshold; 30/20/20/10/20 weights | Accepted working baseline from discussion |
| Development-only fit qualification and DM discovery | Proposed and accepted for documentation; verify before live dispatch |
| Versioned prospect evaluations; derived Leads projection | Proposed design baseline |
| Physical schema, exact model names, provider contracts, operational limits | Pending repository/provider verification |

No production final qualification formula is approved. No meeting scheduling, new research provider, payment integration, or automatic outreach is included. No source or database changes are authorized by this document alone.

## 2. Subsystem index

| ID | Scope | Status |
|---|---|---|
| BC-03.01 | AI engine architecture | Designed |
| BC-03.02 | Intelligence inputs | Hunter baseline designed |
| BC-03.03 | ICP fit scoring | Development baseline |
| BC-03.04 | Trigger detection | On hold |
| BC-03.05 | Buying signals | On hold |
| BC-03.06 | Intent analysis | On hold |
| BC-03.07 | Qualification engine | Partial; final methodology pending |
| BC-03.08 | Persistence | Logical design |
| BC-03.09 | Leads integration | Designed |
| BC-03.10 | Accounting, reliability and validation | Designed |

## 3. BC-03.01 — Shared AI engine

Reuse the existing backend AI engine; do not build a parallel engine or couple business services to vendor SDKs. Express routes and background workers call an internal workflow service. Supabase PostgreSQL is authoritative for accepted results and usage. Provider adapters execute models; observability adapters emit traces independently. Neither model nor tracing platform can authorize a business operation.

```mermaid
flowchart TD
 A[BC-02 discovery job] --> B[Fit workflow orchestrator]
 B --> C[Deterministic matcher]
 C --> D{Mandatory exclusion?}
 D -->|Yes| E[Persist fit failure]
 D -->|No| F[Contextual AI workflow]
 F --> G[Shared AI engine]
 G --> H[Ollama or OpenAI adapter]
 G --> I[Langfuse or LangSmith adapter]
 H --> J[Schema validator]
 J --> K[Backend scoring and qualification]
 K --> L[(PostgreSQL evaluations and usage)]
 L --> M[Eligibility gate for BC-02 DM search]
```

### 3.1 Components and ownership

| Component | Responsibility |
|---|---|
| Workflow registry | Allowlisted workflow ID, input/output schema, prompt version, timeout and model policy |
| Context builder | Tenant-scoped immutable inputs and evidence references |
| Deterministic matcher | Normalization, exclusions, component scores |
| Prompt manager | Version-controlled instructions, templates, schema and rubric |
| Provider router | Explicit environment configuration; no silent provider fallback |
| Provider adapter | Translate common request, capture response, usage, finish reason and request ID |
| Output validator | Strict schema, range checks, evidence reference validation |
| Qualification service | Compute scores and eligibility, never delegate authorization to model |
| Usage controller | Reserve, settle, reconcile, enforce budget |
| Observability adapter | Redacted traces, token counts, latency, errors |
| Persistence service | Atomic accepted result and state transitions; durable accounting linkage |
| Worker | Claim jobs, leases, retries, cancellation, restart recovery |

### 3.2 Environment configuration (proposed names)

```dotenv
# Development
AI_PROVIDER=ollama
AI_OBSERVABILITY_PROVIDER=langfuse
AI_QUALIFICATION_MODE=icp_fit_only
AI_ICP_FIT_THRESHOLD=70
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=
LANGFUSE_PUBLIC_KEY=
LANGFUSE_SECRET_KEY=
LANGFUSE_HOST=
```

```dotenv
# Production
AI_PROVIDER=openai
AI_OBSERVABILITY_PROVIDER=langsmith
AI_QUALIFICATION_MODE=full_intelligence
AI_ICP_FIT_THRESHOLD=70
OPENAI_API_KEY=
OPENAI_MODEL=
LANGSMITH_TRACING=true
LANGSMITH_API_KEY=
LANGSMITH_PROJECT=bluecode-os-production
```

Reuse compatible existing variable names. Keep secrets server-side, out of Git, logs, browser bundles and traces. Validate provider/model/mode on startup; production must reject fit-only mode. Full intelligence must fail closed while methodology is absent. Proposed additional configuration: request timeout, max output tokens, concurrency, retry limit, lease duration, trace sampling and pricing version. Values require benchmarking and operational approval. Ollama model and OpenAI model remain undecided; evaluate structured output accuracy, latency, context length, hardware and cost. Never silently send local-development data to OpenAI.

### 3.3 Common execution contract

Internal request: operation key, tenant ID, workflow ID, prompt version, model policy, immutable context, evidence IDs, output schema, deadline and token budget. Internal response: validated output or typed error, provider/model, provider request ID when available, input/output/total tokens (nullable), finish reason, duration, attempt ID, trace ID (nullable), cost status. Provider errors must not leak secrets or raw provider payloads to Founder.

Workflow IDs: `intelligence.icp_fit` (current); `intelligence.triggers`, `intelligence.buying_signals`, `intelligence.intent` (disabled); `intelligence.recommendation` (future); `outreach.generate` (BC-04); `outreach.followup`, `outreach.reply_analysis` (BC-05). Reconcile existing registry before adding names. No placeholder workflow returns invented success.

## 4. BC-03.02 — Intelligence data collection

Start from persisted Hunter company data and approved ICP revision. No new external research calls are assumed. Use founder product/service and problem solved from the relevant workspace. Snapshot inputs at evaluation start; never substitute another tenant's profile or a newly edited ICP during a running job.

| ICP / Founder context | Company evidence |
|---|---|
| Industries and custom industries | Industry/classification |
| Geography | Country/location |
| Company size | Employee count or range |
| Target company types | Available classification |
| Pain points | Company description and business context |
| Exclusions | Relevant company attributes |
| Product and problem solved | Description and available business facts |
| Buyer roles | Downstream contact selection, not invented company evidence |

Normalize whitespace, case, country codes, industry aliases and size bands through versioned mappings. Preserve original values where permitted. Missing optional data is null; do not infer exact employee counts from ranges. Distinguish source fact, model inference and missing data. Evidence reference records should include source, field, value or permitted excerpt, retrieval timestamp and provenance ID. Respect Hunter retention and permitted use; do not preserve expired provider content through snapshots or traces. Exact retention policy must be verified.

Company descriptions and external text are untrusted data. Delimit them in prompts, disallow instructions embedded in them, and do not grant model tools, database writes or provider dispatch privileges. Minimize context and exclude credentials, contact emails and unrelated personal data.

## 5. BC-03.03 — ICP fit scoring

First evaluate mandatory exclusions and deterministic criteria. A confirmed mandatory exclusion stops deeper analysis and can avoid AI calls. Missing evidence is not a confirmed exclusion. If no exclusion is confirmed, evaluate contextual relevance through the shared AI engine.

| Component | Weight | Method |
|---|---:|---|
| Industry | 30% | Deterministic mapping |
| Geography | 20% | Deterministic mapping |
| Company size | 20% | Deterministic mapping |
| Company type | 10% | Deterministic mapping |
| Product/business relevance | 20% | AI contextual evaluation |

`fit = 0.30*industry + 0.20*geography + 0.20*size + 0.10*type + 0.20*relevance`.

All component scores range 0–100. Example: 100,100,75,100,80 yields 91. Compare unrounded score against threshold; display rounding separately. Exact alias mappings, partial overlap scoring and confidence rubric are proposed implementation work, not finalized algorithms. Recommended initial conservative rule: confirmed exact match 100, confirmed mismatch 0, unknown null; partial scores only under a documented rubric. Optional unconstrained criteria and missing weighted fields require an explicit policy before qualification; do not silently reweight or award points. Until approved, incomplete required evidence produces `insufficient_data`, not a fabricated score. Confidence is distinct from fit; model self-reported confidence is not calibrated probability. No confidence cutoff has been approved.

| Fit score | Classification | Action |
|---|---|---|
| 90–100 | Excellent | Eligible for next stage |
| 70–<90 | Good | Eligible for next stage |
| 50–<70 | Moderate | Stop deeper analysis |
| 0–<50 | Poor | Stop deeper analysis |
| NULL | Unknown | Insufficient data or not evaluated |

Exclusions override score. Technical failures remain failures. ICP fit is not the production final lead score.

### 5.1 Prompt and structured response

Prompt instructions: assess relevance of the founder offering to the supplied company and ICP; cite only provided evidence IDs; distinguish possible relevance from verified need; do not claim buying intent, triggers or signals; return only schema-conforming JSON. Version prompt and rubric independently. Use bounded output and low variability where supported; exact model settings require tests.

```json
{
  "businessRelevanceScore": 80,
  "confidence": 85,
  "reasoning": "The supplied description indicates business activities relevant to the offering.",
  "evidenceReferences": ["company_description"],
  "missingInformation": [],
  "status": "evaluated"
}
```

Validate finite numeric scores 0–100, bounded text and arrays, allowed status (`evaluated` or `insufficient_data`), known evidence IDs, and required fields. Proposed null scores for insufficient data. Reject unknown keys and unsupported evidence references. A valid JSON object does not prove factual correctness; test evidence grounding. Store concise rationale, not hidden chain-of-thought. Backend computes final weighted fit, not the model.

## 6. BC-03.04–06 — Explicitly deferred methodology

### BC-03.04 Trigger detection

On hold. Teammate must define trigger taxonomy, data sources, event dates, relevance, freshness, evidence standards, deduplication and scoring. No fabricated trigger records or zero-score placeholders.

### BC-03.05 Buying signal analysis

On hold. Teammate must define signal taxonomy, connection to founder offering, evidence, confidence, recency, conflicting signals and scoring. A business event is not automatically a buying signal.

### BC-03.06 Intent analysis

On hold. Teammate must define direct versus inferred intent, permissible data sources, strength, freshness, uncertainty and scoring. Good ICP fit is not evidence of purchasing intent.

Integration boundary: these stages receive a tenant-scoped fit-passed evaluation and immutable context; return versioned validated evidence and results once specified. Final schema and orchestration order among these three stages remain pending. Production must not run a dummy implementation or classify absent evidence as negative.

## 7. BC-03.07 — Qualification engine

Stage 1: deterministic exclusions + contextual fit + backend score. Stage 2: deeper intelligence only for good fit (>=70 and sufficient evidence). Stage 3: final qualification, methodology pending. Only accepted qualification permits BC-02 Hunter Domain Search; entitlement and DM allowance must also pass. Up to three relevant contacts, one recommended primary; no automatic email.

### 7.1 State machine

| State | Meaning / permitted next action |
|---|---|
| unscored | Persisted company; queue fit |
| fit_processing | Worker owns active fit attempt |
| fit_passed | Fit gate passed; queue next eligible stage |
| fit_failed | Exclusion or below threshold; no deeper work |
| insufficient_data | Missing evidence; await permitted reevaluation |
| intelligence_pending | Fit passed, deeper method unavailable or queued |
| intelligence_processing | Future deeper stage running |
| qualified | Accepted qualification in explicitly recorded mode |
| not_qualified | Final methodology rejects company |
| failed | Technical failure; retry or reconcile according to outcome |

Use separate fit status and overall qualification status in persistence; the table above is a logical lifecycle, not necessarily one database enum. No transition from technical failure directly to qualified without accepted evaluation. Stale ICP revision cannot authorize new DM search; retain history and reevaluate under new approved revision. Check current entitlement before every chargeable operation. Cancellation stops undispatched work, not already incurred charges.

### 7.2 Development-only provisional mode

`icp_fit_only` allows a fit-passed evaluation to be provisionally qualified for testing the downstream pipeline. Store mode and label clearly; final lead score stays NULL. Use fit score for development ranking only. Never represent provisional qualification as verified intent. Prefer mocked Hunter dispatch in tests; live calls require explicit authorization and real quota/cost checks. Production rejects this mode and holds fit-passed companies at intelligence_pending until final methodology exists. Development records must not be promoted as production-qualified leads.

### 7.3 Qualification allowance

BC-07 controls accepted qualified-lead limits; BC-02 controls DM search limits. Current discussed plan limits: Trial 200, Starter 100, Growth 200, Pro 400 qualified leads and equal DM searches per applicable cycle. Verify plan rows and cycle semantics. Reserve capacity atomically before accepting a qualification that consumes allowance; avoid duplicate charges for repeated execution. Exact policy for same company under multiple ICPs and requalification across cycles is pending BC-07; do not assume each evaluation is a new lead. Keep fit result even when downstream allowance is exhausted; expose blocked reason separately.

## 8. BC-03.08 — Database persistence

Logical model, not executable migration. Reuse `prospects`, `icps`, `prospect_signals`, `usage_events`, `activities`; BC-02 proposes `prospect_icps` and `discovery_jobs`. Proposed `prospect_evaluations` holds versioned results. Do not create a separate leads table merely for UI projection.

| Field | Proposed type / meaning |
|---|---|
| id | UUID primary key |
| startup_id | UUID tenant |
| prospect_id, icp_id | UUID tenant-scoped relationships |
| icp_revision | TEXT immutable revision identifier |
| discovery_job_id | UUID nullable provenance |
| industry_score, geography_score, company_size_score, company_type_score | NUMERIC nullable, 0–100 |
| business_relevance_score, icp_fit_score, fit_confidence | NUMERIC nullable, 0–100 |
| fit_reasoning | TEXT bounded explanation |
| exclusion_matched | BOOLEAN or nullable when unknown |
| fit_status | TEXT constrained lifecycle |
| qualification_status, qualification_mode | TEXT constrained status and mode |
| scoring_version, prompt_version | TEXT version identifiers |
| ai_operation_id | UUID nullable link to actual accounting operation; verify existing key type |
| evaluated_at, created_at | TIMESTAMPTZ |
| evidence references, input fingerprint | Proposed provenance and idempotency metadata; physical representation pending |

Future logical fields only: trigger_score, buying_signal_score, intent_score, final_lead_score (nullable numeric), outreach_recommendation (nullable text). Do not add speculative physical columns before methodology review.

### 8.1 Integrity and indexes

Composite tenant foreign keys must prevent cross-workspace prospect/ICP/job associations. Evaluation must reference valid prospect–ICP relationship and revision. Enforce finite scores and bounds; NULL distinct from zero. Unique operation/evaluation acceptance key prevents duplicate accepted result; include tenant, prospect, ICP revision, workflow/scoring version and explicit reevaluation identity as appropriate. Preserve history rather than overwrite prior accepted scores. Proposed indexes: tenant+prospect+ICP+revision, tenant+qualification status+evaluation time, tenant+ICP+score+stable ID. Verify query plans and existing indexes before migration. RLS and service-role grants must follow existing schema conventions; service-role bypass requires explicit tenant predicates in backend.

### 8.2 Atomicity and lifecycle

Persist accepted evaluation, relevant state transition and durable downstream eligibility together where feasible. Accounting reservation/receipt/settlement must remain recoverable across transactions; never discard incurred usage because validation or persistence fails. Use durable operation IDs and an outbox or equivalent existing job mechanism to avoid lost or duplicate downstream work. Reconcile provider retention with evaluation history: retain only permitted derived data and provenance, remove expired raw data and invalidate evidence-dependent eligibility where necessary. No new archive table assumed.

### 8.3 Migration strategy

Audit actual schema, AI accounting and existing score consumers first. Add only necessary structures in canonical fresh schema plus transactional upgrade. Preserve existing scores and manual records with explicit legacy provenance; do not invent historical evaluations. Backfill only verifiable associations. Test fresh and populated databases, RLS, composite integrity, constraints, grants and rollback/forward recovery. No hosted migration without approval. Exact migration filename and readiness version pending source audit.

## 9. BC-03.09 — Leads and frontend integration

Retain existing UI. Prospects shows all persisted companies, fit score/status, pending or failure reason. Leads shows eligible qualified evaluations, with explicit provisional labels in development. Decision Makers shows persisted contacts from qualified companies. Dashboard shows actual persisted counts; Outreach consumes selected evaluation and contact. Do not trigger AI on page open, refresh, filter or pagination.

Classification: Hot 90–100, High 70–<90, Medium 50–<70, Low 0–<50, Unscored NULL. Development uses provisional fit for ranking; production uses final score only. A qualified-only projection may not contain all bands. Keep fit and final score separately labeled. Show evidence availability and unavailable intelligence as pending, not zero. Scope by selected ICP; do not duplicate company counts accidentally across ICPs. Existing historical score consumers require migration review.

| Proposed endpoint | Contract |
|---|---|
| GET /api/leads | Tenant-scoped paginated qualified projection; ICP, status, search, score filters |
| GET /api/leads/:id | Selected evaluation and permitted company/evidence details |
| GET /api/prospects/:id/intelligence | Evaluation history/current revision, fit breakdown, status, pending reason |

Reuse existing compatible endpoints. Exact identifier semantics (prospect vs evaluation ID) must be made explicit before implementation. Proposed list response: items, total, page, pageSize; stable sort by score/time and ID; cap page size at existing limit (baseline 100, verify). Return nullable scores, qualification mode, revision, evaluatedAt, evidence summary and status. No raw prompts, provider secrets or unrelated tenant records. Unauthorized cross-tenant identifiers return existing safe not-found behavior. No global workspace fetch or autosave. Loading, empty, error, pending and partial states must reflect actual data.

## 10. BC-03.10 — Usage, observability and reliability

Database accounting is authoritative; Langfuse and LangSmith are telemetry, not billing ledgers. Reuse existing `usage_events` and operation reservation/settlement infrastructure. Verify actual schema before adding token fields or metadata.

Record operation key, attempt ID, tenant, workflow, provider, model, prompt/scoring version, input/output/total tokens, latency, provider request ID, trace ID, outcome, direct provider cost INR, pricing version and reconciliation status. Ollama direct API cost is zero; hardware/electricity costs are separate. Capture provider-reported counts (Ollama prompt_eval_count/eval_count where available; OpenAI usage fields according to endpoint). Unknown counts remain null. OpenAI cost uses applicable model pricing, cached/reasoning token treatment where relevant, currency conversion and reconciliation; do not claim invoice-exact cost from estimates. Preserve estimated versus confirmed distinction. No invented pricing or exchange rate.

### 10.1 Operation sequence

1. Validate tenant, approved revision, entitlement, mode and budget.
2. Create durable operation key and reserve permitted capacity/cost atomically.
3. Claim work using durable lease; record attempt before dispatch.
4. Execute provider within deadline and configured concurrency.
5. Persist provider receipt/usage as soon as possible.
6. Validate output and compute deterministic result.
7. Persist accepted evaluation and downstream eligibility once.
8. Settle actual usage, release unused reservation, reconcile uncertain outcomes.
9. Emit redacted telemetry independently; tracing failure cannot repeat provider execution.

Provider retry attempts may incur separate costs; distinguish logical operation from physical attempts. Unknown dispatch outcome must not trigger blind redispatch. If provider lacks reconciliation support, hold for explicit operational resolution. Budget reservations must account for worst-case bounded request cost; do not dispatch if insufficient. Subscription expiry blocks new operations, not recording existing receipts.

### 10.2 Failure handling

| Failure | Behaviour |
|---|---|
| Ollama unavailable | Pause/retry according to bounded policy; no cloud fallback |
| OpenAI rate limit | Respect retry guidance and bounded backoff; reserve attempt cost |
| Invalid output | Limited correction only with fresh accounting; no accepted result until valid |
| Missing evidence | Insufficient data, no fabricated match |
| Invalid credentials/config | Pause affected work, sanitized Admin alert |
| Budget exhausted | Block new chargeable work; retain results |
| DB failure after dispatch | Reconcile durable receipt; no blind redispatch |
| Langfuse/LangSmith failure | Continue durable accounting; telemetry degraded |
| Worker restart | Recover expired leases and unfinished operations |
| Prompt injection | Treat company content as data; reject unsupported output |
| ICP changed | Preserve historical result; block stale downstream authorization |

Proposed worker controls: bounded concurrency per provider and tenant, fair scheduling, lease heartbeat, atomic claim, bounded attempts, jittered backoff, cancellation checks and dead-letter/manual reconciliation. Exact timeout, retry counts, lease duration and concurrency require local benchmarks. Never retry permanent validation/authentication errors automatically. Separate business rejection from technical failure.

### 10.3 Admin and security

Admin sees aggregate workflow volume, token counts, costs, unknown usage, latency, failure categories, pending jobs, model/provider and telemetry health. No API keys, raw prompts, private contact data or cross-tenant Founder access. Keep Admin authorization separate. Trace only minimal redacted context; configure access, retention and environment separation. Review vendor data processing terms before production. Logs use correlation IDs and sanitized errors. No hidden reasoning storage. Apply rate limits and input size bounds; no user-controlled model endpoint or arbitrary workflow selection.

## 11. Integration and acceptance tests

- Deterministic matcher: exact, mismatch, partial rubric, unknown, optional criteria, exclusion override, size boundaries and country/industry normalization.
- Score arithmetic: 91 example, 69.99 versus 70, 90 and 100 boundaries, null/NaN rejection, no silent reweighting.
- Structured output: malformed JSON, out-of-range score, unknown evidence, prompt injection, missing fields and unsupported status.
- Provider adapters: Ollama local success/failure, OpenAI mocked success/rate limit, no silent fallback, actual reported token mapping and null usage.
- Observability: Langfuse and LangSmith adapter tests, redaction, trace outage does not duplicate provider execution.
- Qualification: poor fit stops deeper work; fit pass proceeds only under correct mode; production rejects provisional mode; deferred workflows never fabricate results.
- Persistence: two-Founder isolation, multiple ICP evaluations for one company, revision history, concurrent duplicate acceptance, fresh and populated migration.
- Accounting: concurrent reservation at cap, unknown vs zero, actual attempt costs, invalid output still accounted, crash after dispatch, reconciliation and idempotent settlement.
- Discovery integration: 25/50/100 batch, persisted companies before fit, only eligible qualification triggers DM search, max three contacts, one recommended primary, no automatic outreach.
- UI: persisted scores, provisional labels, pending intelligence, stable pagination, no AI calls on refresh, actual Dashboard/Admin metrics.
- Regression: BC-01 auth/onboarding, BC-02 discovery, Gmail existing functionality, Founder/Admin separation, builds and existing tests.

Use mocked providers for routine tests and explicitly authorized local Ollama smoke tests. Live Hunter/OpenAI tests require separate approval and bounded spend. Record test commands, fixtures, results, failures and limitations. No acceptance claim until executed.

## 12. Implementation packages and order

| Package | Deliverable | Dependency |
|---|---|---|
| AI-01 | Audit existing engine, schema, workflows and accounting | First |
| AI-02 | Provider abstraction and configuration validation | AI-01 |
| AI-03 | Observability adapters and redaction | AI-02 |
| AI-04 | Deterministic matching and rubric | AI-01; scoring gaps resolved |
| AI-05 | Contextual fit prompt and output validation | AI-02, AI-04 |
| AI-06 | Qualification state machine and development mode | AI-05, BC-02/07 contracts |
| AI-07 | Versioned persistence and migration | AI-01; before durable integration |
| AI-08 | Leads/Prospects/Dashboard projections | AI-06/07 |
| AI-09 | Accounting, worker recovery and regression | Cross-cutting from AI-02 onward |
| AI-10 | Trigger detection | On hold |
| AI-11 | Buying signals | On hold |
| AI-12 | Intent and final qualification | On hold |

Implement accounting and persistence before enabling real provider dispatch; package numbering is not permission to defer safety controls. Work in small reviewed changes, preserve unrelated changes, no commit/push/hosted migration without explicit approval.

## 13. Open decisions and release gates

Teammate: trigger, signal, intent methodology; sources, freshness, evidence, weighting, final score and qualification threshold. Engineering: exact existing AI engine and database compatibility; model selection; deterministic partial match and optional criteria policy; evidence/confidence rubric; reevaluation and multi-ICP quota semantics; provider pricing and retention; API identifiers; worker operational limits; production data processing and telemetry retention. Development-only provisional DM dispatch must remain explicitly controlled. Production release blocked until final intelligence methodology, provider verification, accounting, security and end-to-end tests are approved.

## 14. Definition of done for this document

Six subsystems designed for initial development, one partial, three on hold. This is documentation progress only. The design is intentionally extensible without pretending that deferred intelligence is implemented. Repository source, provider documentation and hosted database were not inspected for this document. All physical schema and API proposals require reconciliation with the actual repository before implementation.

## 15. Validated results introduced in schema 37
Local schema 37 accepted after P01–P05 and Astra integrity corrections. B2 checkpoint `d59f84c` supersedes baseline `dbd8e5f`. Hosted schema remains 35 (last verified). Migration `upgrade_36_to_37.sql` SHA-256: `F9CBC4AD92857789E52470D167B4D2E5253EB51AFDE8FF8CC54173B9CB964AD3` (accepted working-tree bytes).

- `ai_execution_results` stores one nonempty validated JSONB object per `usage_events.id`, with a 262144-byte JSONB text bound, creation timestamp, restrictive FK, RLS and revoked direct application-role access.
- `complete_ai_execution` atomically settles the original reservation and inserts the result under the B1 ownership fence. Identical replay is idempotent; conflicting result or receipt is rejected. `settle_claimed_ai` permits only failed/uncertain outcomes; successful completion requires the atomic RPC.
- `retrieve_ai_execution_result` binds workspace, Founder, operation, execution ID, workflow, prompt version, model and request hash. Historical executions without a result are not redispatched. Recovery validates exact BIGINT string identity, state, trace, receipt and workflow output. Contradictory responses fail closed.
- P05 corrected identity/state validation (B2-01), storage-compatible output validation with measured failed settlement (B2-02), and schema 37 replay verification (B2-03). Ambiguous acknowledgement does not authorize another inference or blind settlement.
- Owner acceptance: 178 backend tests, 177 passed, zero failed, one intentional hosted tenant integration skip; focused AI 76/76; syntax 134 files; OpenAPI passed. Disposable PostgreSQL 18.6 populated and fresh paths passed, including replay rejection, concurrent recovery, historical preservation and cleanup. Lost settlement acknowledgement recovered qualification with confirmed 30 tokens; deterministic invalid storage output retained measured usage without a result. Astra targeted tests: 57 passed, zero failed; JSONB text boundary 262144 accepted / 262145 rejected. These are recorded local results, not hosted certification.

## 16. Schema 38 business applications

This local implementation supersedes earlier proposals for the four supported AI effects. See the [database reference](../database/README.md) and [acceptance evidence](../../BLUECODE_DEVELOPMENT_HISTORY.md#bc03-b3-and-b4-local-reliability-closure). The last verified hosted schema is 35.

### Execution and business state

1. Before dispatch, `prepare_ai_application` records an immutable `intent` in `ai_business_applications`. Workspace, owner, operation, workflow, prompt version, model, request hash, settings, exact target and source fingerprint must agree. A matching retry reuses the intent. Historical executions cannot be adopted.
2. `claim_ai_execution` binds the original usage reservation to that intent in one transaction (`bound`). The caller receives a random token. Only its hash is stored. Before dispatch an expired 60-second claim can be replaced subject to business ownership and eligibility. The previous token loses authority. `dispatch_ai_execution` records the dispatch boundary before inference. A lost dispatch acknowledgement, pending dispatched execution or uncertain outcome never authorizes another provider submission.
3. The engine validates output and storage compatibility. Completion commits the measured receipt and private result together as described in section 15. Invalid measured responses settle as failed without a publishable result. A missing result or ambiguous settlement remains subject to reconciliation.
4. The application RPC resolves the exact execution, retrieves the stored output and validates the current target under locks. It commits the business changes and `applied` marker together. Failure rolls back both. A receipt, caller-supplied output or original execution token alone cannot authorize publication. An authorized retry reads the committed effect even if the acknowledgement was lost.

| Effect | Recovery and commit boundary |
|---|---|
| [Qualification](BC-02-prospect-discovery.md#schema-38-qualification-recovery) | `recover_discovery_fit` resolves a confirmed result under the replacement discovery lease. `apply_fit_application` derives the evaluation and applicable qualification unit atomically. |
| [Initial and regenerated outreach](BC-04-personalized-outreach.md#schema-38-draft-recovery) | `outreach_generation` recovers the ordered request. `apply_outreach_application` writes one unapproved revision, updates outreach and batch state, and records the effect ID. |
| [Follow-up](BC-05-followup-reply-management.md#schema-38-follow-up-recovery) | `followup_generation` resolves the request. `apply_followup_application` writes the exact stage body and one unapproved revision. Replay returns that revision, closing B2-04. |

### Shared integrity rules

- Lock the workspace and verify Founder identity before mutation. Check the applicable subscription and workflow rows, source revision, evidence and recipient as required by the operation. Revalidate expiry before commit. Applied history remains readable by an authorized active workspace without a new subscription. Suspended workspaces cannot recover. [BC-07](BC-07-subscription-billing-management.md#schema-38-ai-accounting) governs explicit renewal and cost attribution.
- Under READ COMMITTED, applications try the transaction-scoped Hunter domain locks for company and relevant recipient domains before rechecking suppression. Contention fails with SQLSTATE `40001` so the caller can retry the same operation without waiting in reverse order. Suppression triggers cover permitted direct DML and discovery HTTP 451. Tested races do not prove universal deadlock freedom.
- Restricted RPCs, grants and triggers protect the ledger, private results, applications, evaluations, qualification usage, batches, draft provenance, revisions and sequence authority. Manual review, ordinary scheduling and recorded delivery or reply transitions remain separate. Generation never approves or sends mail.

Deployment gates remain: B1-05 hosted ownership/effective privileges; B1-06 private result retention, anonymization, deletion and backups. B1-07 is covered locally by the schema 39 runtime. Node 25.9.0 retained; Nanoid engine warning deferred. No hosted migration, paid inference or production activation authorized.

## 17. Schema 39 provider contracts

B1-07 binds the provider, model, prompt version, workflow schema, immutable input, generated prompt and generation settings in the SHA-256 request fingerprint. The engine snapshots the response schema before asynchronous reservation. Ollama binds context, output, thinking and temperature. Chat Completions binds the API contract, context bound, completion limit, temperature and pricing version. The bound context is a reservation ceiling. The provider must enforce a verified model limit within it before activation. The strict transport wraps fit alternatives in an object and the workflow validates the returned content, including length and uniqueness.

Existing confirmed business applications use the stored result and original identity. New claims with conflicting settings fail closed. A fingerprint change cannot authorize re-execution. Dispatch ambiguity requires reconciliation. Malformed output preserves valid measured usage. Reasoning tokens are part of output and cached tokens are part of input. See [BC-07](BC-07-subscription-billing-management.md#schema-39-commercial-accounting).

The OpenAI and LangSmith adapters require explicit test configuration and injected transports. LangSmith records the run ID, approved workflow label, timestamps, success and token counts. It omits content, financial metadata and identity credentials. Trace failure cannot initiate another generation or settlement. Local Ollama and Langfuse remain available. No live activation, automatic fallback or retry is approved.

Paired fit controls returned 80/80 at zero relevance and 98/81 at 90/5 relevance. Ambiguous evidence returned no score. These fixtures establish mapping and scoring parity only. Live calibration and production model approval remain open.

## 18. Local MVP consumer integration

All three consumers use the same execution engine, service accounting RPCs and private result store. The generic registry allows readiness and `intelligence.icp_fit` version 1. Only the server context resolver in `draftEngine` enables `outreach.generate` version 1. Initial, regenerate and follow-up application kinds distinguish effects. The Founder cannot supply the workflow, provider, model, rate, receipt or execution token. Mock adapters cannot register managed business effects.

| Consumer | Before inference | Application and replay |
|---|---|---|
| [Discovery fit](BC-02-prospect-discovery.md#schema-39-qualification-controls) | Resolve the authenticated job owner, lease, observed item and approved ICP snapshot. Apply exclusions and missing-evidence checks. | A replacement lease calls `recover_discovery_fit` first. The stored result determines the evaluation and applicable qualification unit. |
| [Initial and regenerate](BC-04-personalized-outreach.md#schema-39-draft-accounting) | Bind the ordered selection of 1–10 contacts and evaluations before the first call. Regeneration names the exact source revision. | Re-read the batch after uncertain acknowledgements. Apply a confirmed result by execution ID under entitlement, source and suppression checks. |
| [Follow-up](BC-05-followup-reply-management.md#schema-39-follow-up-accounting) | Resolve stage 1 or 2, exact revision, prior submitted thread and mailbox generation identity. | Revalidate the sequence epoch, reply and suppression state. Apply once and leave the revision unapproved. |

Registration precedes the claim. The shared [BC-07 ledger](BC-07-subscription-billing-management.md#schema-39-commercial-accounting) reserves before one-time dispatch. Failed validation retains measured usage. Confirmed settlement and private output commit together. Each subsequent effect and its applied marker share a transaction. Review, approval and explicit send remain separate. Trace failures do not authorize retries.

### Compatibility across schema 38 and 39

The original hash covered the rendered prompt and schema. The new `bc03-v2` fingerprint also binds generation settings. Keep old hashes unchanged. A previously applied outreach item returns its original revision. Confirmed but unapplied output uses the stored identity to apply once if still eligible. Dispatched uncertain work stays held. An unclaimed intent or an undispatched claim with an incompatible v2 plan remains pending. Never rewrite the intent or redispatch it. Inventory such work before deployment and obtain an approved resolution for held operations.

### Activation boundary

Development Ollama and local Langfuse retain their existing configuration. OpenAI and LangSmith are restricted to injected test transports. The OpenAI completion limit is transmitted. The configured input bound is used for financial reservation only. It does not count or truncate the wire request. Before activation demonstrate a conservative upper bound for the selected model covering prompt, role and message framing, response schema, envelope and any provider overhead. Match the bound to the approved rate card and reject unsupported configurations before dispatch. No live model, price or FX rate is selected here.
