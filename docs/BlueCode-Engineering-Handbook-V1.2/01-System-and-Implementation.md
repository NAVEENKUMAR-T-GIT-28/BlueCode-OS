# System and implementation guide

## Product purpose and scope
BlueCode OS is a Founder-focused B2B prospect discovery, qualification and personalized outreach platform. It guides a Founder from startup profile and ideal customer profile (ICP) through evidence-backed prospect evaluation, decision-maker selection, human-approved outreach, reply handling, follow-up review and analytics. It is not an autonomous bulk-mail sender. The subscription layer limits consumption and financial exposure. Admin and payment processing are deferred, not implicitly available because source exists.

## Architecture
```mermaid
flowchart TD
  F[Founder React / Vite :5173] -->|Cookie session + CSRF| E[Express :4000]
  E --> M[Mounted Founder modules]
  M --> D[Supabase client / PostgREST]
  D --> P[(PostgreSQL schema 46)]
  M --> A[Central AI runtime]
  A --> O[Local Ollama :11400]
  A --> L[Optional Langfuse :3000]
  M --> H[Hunter - locked by default]
  M --> G[Gmail - explicit authorization]
  W[Discovery and email workers] --> P
  W --> A
  W --> G
  X[Retained Admin :5174 - deferred]
```
The API is a modular monolith. PostgreSQL owns durable state, transactional reservations, ownership and lifecycle fences. Workers perform external operations only after claims. The frontend presents projections and explicit user actions; it must not become a second authority for scoring, billing or dispatch. Local PostgREST listens on 127.0.0.1:54042; PostgreSQL is inside the managed Docker network. Hosted Supabase is a separate environment, not the default development database.

## Repository map
| Area | Responsibility |
|---|---|
| `backend/src/app.js`, `server.js`, `bootstrap/modules.js` | Express construction, startup, mounted routes |
| `backend/src/core/` | Auth, origin guard, error handling, readiness |
| `backend/src/config/env.js` | Runtime environment validation |
| `backend/src/infrastructure/` | Database and provider transports |
| `backend/src/ai/runtime/` | AI configuration, engine, workflow validation, receipts and observability |
| `backend/src/modules/` | Domain services and routes |
| `backend/supabase/` | Canonical schema, reference seed, sequential upgrades and maintenance |
| `backend/scripts/`, `backend/tests/` | Launchers, workers and regression harnesses |
| `frontend/src/` | Existing Founder React pages, API client, context and UI |
| `frontend/tests/` | Projection helpers and isolated browser acceptance |
| `admin/` | Retained separate React Admin application; not mounted by RC1 Founder API |
| `docs/` | HLD, seven LLDs, history, implementation plan and known issues |

## BC-01 Identity and onboarding
Entry points: `modules/auth/routes/index.js`, `modules/founder/onboarding.js`, `profile.js`, `core/middleware/auth.js`. Register with four versioned legal consents; registration creates user and startup, trial activation is separate. Login returns public user and HttpOnly cookies `bc_access` (15-minute HS256 JWT) and `bc_refresh` (opaque rotating secret). Cookies are scoped to `/api`, SameSite=Lax, Secure in production. Protected requests validate issuer, audience, session, user and active workspace. Logout revokes the session. Password recovery uses independent platform SMTP, not Founder Gmail. Do not store tokens in localStorage or treat Admin credentials as Founder credentials.

Founder mutations require the exact allowed origin and `X-CSRF-Token: bluecode-browser`; Phase 10 adds owner and CSRF checks to profile, onboarding, ICP and subscription writes. API client uses credentials include and one shared refresh on 401, retrying once. User/tenant IDs come from authenticated context, never trusted request body. Service-role access bypasses RLS, so explicit tenant filters and SQL ownership checks are essential.

Onboarding covers startup, product/problem, ICP approval and booking setup. Product plus newline plus problem must fit 600 characters for fit evaluation. Preserve interrupted onboarding and returning-session behavior. Relevant tables: startups, users, founder_sessions, auth_challenges, documents, legal_acceptances, icps, subscriptions.

## BC-02 Prospect discovery
Entry points: `modules/prospects/routes/discovery.js`, `services/discovery-contract.js`, `discovery-worker.js`, `company-evidence.js`, `controlled-dm.js`. Explicit approved ICP and request key create a bounded discovery job; workers claim durable items and persist provider observations. Browsing is passive. Keep original observations and evaluation history immutable. Qualification is tied to the exact approved ICP revision and server-owned snapshot, not current client form values. Incomplete observations remain insufficient_data, not zero-scored evidence.

KI-001 permits development-only owner-supplied company evidence. HTTPS source URL, actor and time are recorded separately from immutable Hunter facts; source citation is unverified. Fields industry/location/company_size/company_type max 200, description max 1200; trim, reject unknown fields, require at least one fact. Saving does not trigger evaluation. Use current approved revision, prior insufficient_data fit-only evaluation, fresh eligible observation and stable recovery identity. Do not broaden failed-evaluation eligibility. `canonicalCorrectionFacts` is a reference comparator, not authorization for historical repairs. Equivalent employee bands are normalized before snapshot; old failed evaluations remain immutable.

Controlled Domain Search requires owner, active entitlement, exact current eligible evaluation, fresh observation, no suppression or newer invalidating evaluation, current approved roles and separately authorized provider capacity. The SQL RPC issues a single dispatch ticket; replay cannot issue another. Up to three contacts in the controlled path. Schema 46 preserves valid contacts when billing evidence is uncertain and provides audited reconciliation; unsupported unit is rejected before ranking. A provider result, customer allowance and provider credit are different quantities. Never retry an ambiguous external operation blindly.

## BC-03 AI intelligence
`ai/runtime/engine.js` centralizes provider selection, validation, request fingerprints, durable accounting, execution ownership and observability. `icp-fit.js` defines rubric v1. `outreach.js` supplies managed draft workflows; inspect consumer-specific resolver wiring rather than assuming the default `workflows.js` allowlist includes all workflows. `accounting.js`, `qualification.js`, `provider.js`, `ollama.js`, `observability.js` and `pricing.js` support execution and receipts. Production paid inference is not accepted; OpenAI contract is fixture-only in this runtime. No silent mock or provider fallback.

Fit score = (30×industry + 20×geography + 20×size + 10×type + 20×relevance)/100, each component 0–100. Deterministic fields are exact normalized matches; confirmed exclusions fail; missing fields or description return insufficient_data. AI relevance is the remaining component. Threshold 70. Fit-only mode is development/test only; final production lead score remains NULL. No verified buying intent, triggers or signals may be inferred. Keep unknown distinct from zero. Prompt and scoring v1 remain protected.

Durable flow: register business intent → reserve usage and claim execution → bind request fingerprint and dispatch → validate provider output → persist result/receipt → apply business effect transactionally → replay stored result where authorized. `usage_events`, `ai_execution_results`, `ai_business_applications`, `ai_rate_cards` are core records. Preserve original subscription period, request identity, result/application linkage and trace. Ambiguous dispatch retains hold; recovery must not spend twice. Langfuse is diagnostic, not billing authority. Local accepted model qwen3:4b, context 4096, max output 512, temperature 0, think false, concurrency 1; local runtime timeout normally 60s, hosted RC CPU-only path has separate timeout. Model quality is not established by valid JSON.

## BC-04 Personalized outreach
`modules/outreach/routes/index.js`, `services/batches.js`, `generation.js`, `submission.js`, `delivery.js`, `message.js`, `reconcile.js`. Select eligible current contact/evaluation, register batch and stable request key, generate reviewable drafts. Revision edits and regeneration do not grant approval or send authority. Founder reviews factual claims, approves exact revision, then explicitly enqueues with confirmation. Server controls CTA, signature and opt-out assembly; booking URL only when authorized, reject unauthorized URLs. Link-free discovery/reply drafts remain link-free. Duplicate CTA and unsupported claims are still open.

Submission uses durable reservation and accepted provider receipt. Store Gmail ID, thread ID, recipient, body, subject and approved revision. Gmail accepted is not inherently proof of inbox delivery. Ambiguous response must reconcile, not resend. OAuth state is session-bound, expiring and single-use; mailbox tokens encrypted at rest. Disconnect fences use before revocation. Canonical callback `http://127.0.0.1:5173/oauth/gmail/callback`; exact origin and redirect registration matter. Abandoned attempt cancellation remains a UX gap.

## BC-05 Follow-ups and replies
`modules/followups/routes.js`, `worker.js`, `backend/scripts/email-worker.js`. Two separately reviewed stages. Due reminder or approved text alone does not authorize send. Worker claims lease, checks current revision, subscription, suppression and Gmail thread before dispatch. Reply stops sequence, clears actionable work and releases unclaimed reservations; ambiguous in-flight claims remain held until evidence permits settlement. Late acceptance settles exactly once without reopening sequence. Definitive rejection is recoverable with fresh authorization rather than endless automatic retry. Shutdown stops new claims; idle wait is interruptible. Preserve deduplication of provider reply ID and observation key. Manual reply logging is explicit and does not enqueue mail.

## BC-06 Tracking, analytics and reports
`modules/founder/reads.js`, `dashboard.js`, `pipeline.js`, `outreach/services/tracking.js`; frontend Dashboard, NextBestAction, Pipeline, Reports and view helpers. Owner-scoped projections use actual observations, current qualification and actionable follow-up predicate. Separate accepted submissions, historical contacts, replies and allowance consumption. Opens/clicks are observations, not proof of human intent; confirmed meetings unavailable. Next Best Action uses eligibility and subscription state, not historical qualified count alone. Ambiguous replies route to review. Reports gated by completed trial window; monthly paid reporting remains gated. Three-page PDF export verified offline including failure recovery. Do not fill unavailable metrics with invented zeroes.

## BC-07 Subscription and billing
`modules/subscriptions/entitlement.js`, `lifecycle.js`, `email.js`, schema RPCs and reference seed. Trial 15 days; paid UTC calendar-month periods, renewal after expiry, trial cancellation immediate, paid cancellation at period end, no automatic conversion/renewal or proration. Paid activation internal only; PayU deferred. All plans currently one user. Values provisional until commercial calibration.

| Plan | INR | ICP | Prospects | Qualified | DM | Initial | First | Second | Total mail | API cost cap INR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Trial | 0 | 3 | 400 | 200 | 200 | 200 | 200 | 200 | 600 | 2000 |
| Starter | 5000 | 1 | 200 | 100 | 100 | 100 | 100 | 100 | 300 | 1000 |
| Growth | 10000 | 3 | 400 | 200 | 200 | 200 | 200 | 200 | 600 | 2000 |
| Pro | 15000 | 10 | 800 | 400 | 400 | 400 | 400 | 400 | 1200 | 5000 |

Reservation before dispatch; confirmed actual consumption only once; release definitive non-consumption; hold uncertainty. Initial/first/second each consume their category and total on confirmed send; incoming reply consumes no mail unit. Financial cap shared across relevant consumers. Hunter provider pool is separate from customer allowance: schema 45 period is SQL-owner controlled, starts locked, verified period capacity/opening usage required, no automatic renewal. Free capacity 50 only when verified; internal ₹2.50 valuation is not proof of actual provider charge. Schema 46 reconciles uncertain debit under audited idempotent owner control. Gmail direct cost zero only under verified client policy, not a universal pricing assumption.

## BC-08 Admin (deferred)
Retained source and separate auth/session tables. RC1 `bootstrap/modules.js` mounts only Founder modules; Admin and legacy workspace import/autosave are not mounted. Do not activate legacy routes to fix a missing endpoint. Separate Admin security and release acceptance required.

## Database model and invariants
```mermaid
flowchart LR
 S[startups] --> U[users / founder_sessions]
 S --> B[subscriptions / plans]
 S --> I[icps]
 S --> P[prospects / discovery_jobs]
 I --> V[prospect_evaluations]
 P --> V
 V --> C[decision_makers]
 C --> O[outreach / draft revisions]
 O --> M[mail_messages / observations]
 O --> R[outreach_replies]
 O --> F[followup_sequences]
 B --> L[usage_events]
 L --> A[AI results / business applications]
 L --> H[Hunter credit reservations]
```
This is a conceptual relationship map, not a literal foreign-key diagram. Use the generated schema inventory and canonical SQL for exact keys. The supplied historical Eraser diagrams are schema 40, not schema 46. Never run the canonical fresh schema over populated data. Preserve historical migrations, grants, RLS, transaction boundaries, stable request keys and owner-scoped projections. Schema 46 is the final version function in canonical SQL; earlier definitions in the same file are historical evolution.
