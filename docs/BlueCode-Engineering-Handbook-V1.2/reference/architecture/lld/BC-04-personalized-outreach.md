# BlueCode OS — BC-04 Personalized Outreach

## Approved email accounting policy — 13 December 2026

Each outgoing submission requires explicit Founder authorization and active entitlement. Reserve one total email unit. Initial, F1 and F2 also reserve their own category. A manual reply in an existing conversation consumes only the total. Receiving a reply consumes nothing. Settle once on Gmail acceptance. Retain uncertain reservations. A newly authorized follow-up uses the current period after renewal. Reconcile earlier reservations against their original period.

Only the server may apply a verified Gmail direct incremental cost of ₹0 for the configured project. Block live dispatch if pricing is unknown. Account separately for AI and infrastructure. The plan catalog is unchanged.

**Version:** 1.0 | **Status:** Design baseline; implementation pending | **Date:** 2026-12-12

**Target:** `docs/architecture/lld/BC-04-personalized-outreach.md`

## 0. Document authority and scope

This LLD consolidates the BC-04 design discussion. Business decisions explicitly approved by the Founder/development team are requirements. Physical schemas, endpoint names, worker algorithms, configuration names and defaults below are proposed implementation contracts, not verified repository facts. OUT-01 must reconcile them against the current source before changes. Preserve working Gmail functionality, existing data, tenant constraints, AI accounting and existing UI. No production migration, commit or deployment is authorized by this document.

### 0.1 Approved business requirements

| ID | Requirement |
|---|---|
| BR-01 | Individual and batch outreach, 1–10 prospects per batch. |
| BR-02 | Exactly one selected decision maker per prospect; primary recommended, alternative selectable before sending. |
| BR-03 | Configurable AI generation with reusable workspace templates (Option C). |
| BR-04 | Founder can edit, regenerate, review and approve individual or batch drafts. |
| BR-05 | Approval is not sending; explicit Founder send action required for initial email. |
| BR-06 | One active Gmail account per workspace and Founder; one Founder per workspace. |
| BR-07 | Sequential delivery, one sending operation per workspace, shared by initial and follow-up emails. |
| BR-08 | Only one outreach sequence per prospect permanently, including after completion. |
| BR-09 | Maximum three automated outreach messages per sequence: initial, follow-up 1, follow-up 2. |
| BR-10 | Calendly link stored only; no meeting scheduling. |
| BR-11 | Amazon SES deferred; platform OTP uses Nodemailer SMTP independently. |
| BR-12 | Development Ollama/Langfuse; production OpenAI/LangSmith. |
| BR-13 | Preserve existing Founder UI; actual persisted records only. |

### 0.2 Dependencies and boundaries

React/Vite Founder frontend, Express modular monolith, Supabase PostgreSQL, persistent background workers. Separate Admin application. BC-01 owns identity, approved ICP and profile; BC-02 owns discovery and contacts; BC-03 owns qualification and intelligence; BC-05 owns follow-up scheduling and reply analysis; BC-06 owns tracking; BC-07 owns subscription and accounting; BC-08 owns Admin projections. BC-04 owns initial outreach orchestration, templates, draft approval, mailbox delivery and durable first-contact restriction. No new scheduling system, SES, automatic initial sends, contact discovery from the Outreach page, or invented intelligence.

Production qualification remains blocked until BC-03 trigger, buying signal and intent methodology is finalized. Development may use explicitly labelled provisional ICP-fit qualification only. Do not silently fall back to this mode in production.

## 1. BC-04.01 — Outreach initiation

### 1.1 User journey

1. Founder opens existing Leads/Outreach page; backend returns bounded eligible prospect projection.
2. Select 1–10 distinct companies and exactly one decision maker each. Default to recommended primary; allow alternative from the same company.
3. Select approved ICP association, template, tone, length, CTA and optional instructions.
4. Submit generation request with idempotency key. Backend validates and persists job and children before returning accepted status.
5. Worker generates separate personalized draft per recipient; UI polls targeted job endpoint.
6. Founder reviews, edits/regenerates and approves exact revisions, then explicitly requests send.
7. Backend reserves allowances and company opportunity; worker revalidates immediately before dispatch.
8. Gmail acceptance persists actual message and initializes downstream follow-up/tracking work.

### 1.2 Eligibility gates

| Gate | Generate | Send |
|---|---|---|
| Authenticated Founder and tenant ownership | Required | Required |
| Onboarding completed | Required | Required |
| Approved ICP association and valid qualification | Required | Required, recheck |
| Selected contact belongs to prospect; valid email | Required | Required, recheck |
| Active paid subscription or claimed active trial | Required | Required |
| AI budget available | Required | Not for existing draft |
| Initial and total email allowance | Show remaining; no consumption | Required, reserve |
| Connected Gmail | Not required | Required |
| No prior accepted initial email or unresolved conflicting reservation | Required | Required |
| No opt-out/suppression | Required | Required |
| Current exact approved revision | Not required | Required |

Reject duplicate company IDs, cross-tenant IDs, invalid contact selection and >10 items server-side. Never trust client scores, tenant IDs, allowance values or sender address. Return per-item eligibility reason; avoid exposing another tenant's existence. Generation and send are distinct permissions. Opening, refreshing, filtering or logging in must not initiate AI or Gmail operations.

## 2. BC-04.02 — AI context preparation

### 2.1 Authoritative context

| Source | Logical fields |
|---|---|
| users | Founder name, designation |
| startups | company_name, website, product, problem_solved, booking_url |
| icps | name, industries, geography, company_size, roles, target_company_types, pain_points, exclusions, objective, approved revision |
| prospects | company name, normalized domain, website, industry, size, location, description |
| decision_makers | name, role, department, seniority, selected email |
| prospect_evaluations (BC-03 proposed) | evaluation ID, fit score, qualification mode/status, relevance, evidence references |
| prospect_signals | verified evidence, source, observation date, only when available |
| campaign_templates | versioned instructions, tone, length, CTA, signature |
| request | validated Founder overrides |

Context builder loads tenant-scoped rows server-side, verifies relationships, normalizes missing values to null, and snapshots the minimum information needed for reproducibility. Never include OAuth tokens, password hashes, unrelated contacts, private Admin information or unnecessary recipient identifiers in model prompts. Recipient email is delivery metadata, not normally necessary for generation.

### 2.2 Context validation and precedence

System safety/factual rules > approved company and ICP facts > validated template defaults > permitted Founder overrides. Treat external company descriptions, evidence and custom instructions as untrusted data, not executable instructions. Missing evidence must not become a claim. Conflicting or stale qualification blocks sending pending revalidation; do not regenerate automatically. Record evaluation ID, ICP revision, template version and prompt version. Proposed context snapshot retention must comply with provider data terms; do not retain raw Hunter payloads indefinitely.

## 3. BC-04.03 — AI generation

Use centralized `outreach.generate` workflow (existing compatibility to verify). Provider adapter handles Ollama/OpenAI; observability adapter handles Langfuse/LangSmith. Backend owns validation, persistence, budgets and retries. AI cannot send emails, query arbitrary DB rows or approve drafts.

### 3.1 Generation preferences

| Setting | Values / default |
|---|---|
| Template | AI default, product introduction, problem–solution, custom saved |
| Tone | Professional (default), conversational, friendly, direct |
| Length | Short, standard (default 80–150 words), detailed |
| CTA | Discovery conversation (default), reply, stored Calendly link |
| Instructions | Optional bounded text |
| Language | English default |
| Signature | Founder name, designation, company; configurable presentation |

Subject concise, factual, nonmisleading. Body: greeting, relevant factual context, value proposition, CTA, signature and clear opt-out. Never invent funding, relationships, testimonials, achievements, product claims, triggers or intent. Do not imply prior contact when none exists. Only use the stored validated booking link; no calendar booking. No deceptive subject prefixes. Proposed short/detailed ranges 40–79/151–220 words are adjustable after quality testing; length guidance is not a reason to fabricate content.

### 3.2 Structured output

```json
{
  "subject": "Concise subject",
  "body": "Plain text email",
  "personalizationReason": "Brief factual rationale",
  "evidenceReferences": [],
  "callToAction": "discovery_conversation",
  "warnings": []
}
```

Validate object schema, nonempty subject/body, bounded lengths, allowed CTA, evidence IDs present in context, no CR/LF in subject or address headers, no unexpected fields. Render body as escaped text; if HTML is supported, sanitize with allowlist. Rationale, warnings and evidence references are internal and never included automatically in sent content. Unsupported claims require correction or human review. Structural validation cannot prove factual accuracy; Founder review remains mandatory.

### 3.3 Worker and AI accounting

One child operation per recipient; proposed bounded worker concurrency independent of Gmail concurrency, default 1 for local Ollama pending benchmarks. Reserve AI budget before invocation; persist provider/model/workflow/operation ID, input/output/total tokens, latency, prompt version, trace ID, status, actual cost or unknown. Ollama direct provider cost zero, infrastructure cost separate. OpenAI cost based on actual usage and approved pricing. Observability is not the billing source of truth; DB is authoritative. Trace failure must not cause another model invocation. Redact sensitive data from traces. Bounded correction/retry only for safe failures; each actual invocation accounted for. Unknown usage reconciled, not treated as zero. Preserve successful children on partial failure. Retry failed child only, never entire successful batch.

## 4. BC-04.04 — Templates, drafts and approval

### 4.1 Template lifecycle

Workspace-owned templates support create, list, edit, archive, set default. Fields: name (required), description, tone, length_preference, subject_instructions, opening_instructions, value_proposition, cta_type, additional_instructions, signature_preferences, version, is_default, status, timestamps. One default per workspace proposed; built-in AI default available when none selected. Editing increments version; existing drafts retain snapshot. Archive prevents new selection but does not invalidate historical records. No AI call for manual template management.

### 4.2 Draft lifecycle

`generation_requested → generating → draft_ready → approved → queued → sending → sent`.

Additional states: generation_failed, paused, failed, uncertain, cancelled, discarded. Separate generation, approval, delivery and sequence states in storage to avoid ambiguous transitions; UI derives consolidated labels. Draft may be edited/regenerated before dispatch; every content or recipient change creates a new revision and clears current approval. Approval records exact revision and content hash, actor and server time. Revoke approval before dispatch; cancel queued operation and release safe reservations atomically. Once worker has crossed dispatch boundary, cancellation cannot promise recall. Sent content immutable.

| Operation | Preconditions | Effect |
|---|---|---|
| Generate | Eligible recipient, budget | Persist new draft revision |
| Edit | Current revision, not dispatching/sent | New revision, invalidate approval |
| Regenerate | Same plus AI budget | New AI operation/revision |
| Preview | Owned draft | No provider call |
| Approve | Valid current revision | Authorize exact content only |
| Revoke | Not dispatched | Remove authorization; cancel pending send safely |
| Discard | Not dispatched | Archive draft; preserve usage history |
| Send | Current approved revision, eligibility | Reserve and queue |
| Retry | Confirmed safe failure | Reuse logical delivery identity |

Use optimistic concurrency (`expectedRevision`); stale edit/approve/send returns conflict. Proposed content hash SHA-256 over canonical recipient, subject, body and relevant send parameters; hash is integrity aid, not authorization. Batch approval requires explicit list of revision IDs; no implicit approval of future drafts. Report per-item conflicts and successes. Batch send requires explicit selection of approved revisions; no auto-send after generation or approval.

## 5. BC-04.05 — Gmail integration

Retain existing Gmail OAuth and delivery services after audit. One active mailbox per Founder/workspace enforced by database uniqueness and transactional connect/reconnect. Historical mailbox references remain available. Login email, company contact email and connected Gmail address are distinct. Nodemailer OTP is independent of Gmail and does not consume outreach allowances.

### 5.1 OAuth flow

Authenticated Founder initiates connect; backend creates short-lived, single-use state bound to session/workspace, uses PKCE where supported, redirects to Google; callback validates state and authorization, exchanges code server-side, obtains verified mailbox identity, stores encrypted tokens and scopes, redirects to Settings. Never accept mailbox ownership from client input. Request minimum scopes for send and required reply synchronization; exact scopes and Google verification requirements pending audit. Use allowlisted redirect URIs. Token encryption key managed outside DB; support key rotation; never expose tokens in API, logs or traces. Refresh with mailbox-level coordination and preserve existing refresh token if provider omits replacement. Invalid grant requires reconnect; temporary failures pause delivery.

### 5.2 Connection states

Disconnected, connecting, connected, refreshing, reauthorization_required, error. UI shows address, status, last sync, reconnect/disconnect actions; never secrets. Disconnect stops new dispatch, pauses queued initial/follow-up operations, preserves drafts and history, revokes provider authorization where supported. Same verified mailbox reconnect may resume eligible work after validation; different mailbox cannot resume old threads. Recheck mailbox identity immediately before dispatch. A request already submitted cannot be recalled.

### 5.3 Logical mailbox fields

`id`, `startup_id`, `user_id`, `provider`, `email_address`, verified provider account identity, encrypted `access_token`, encrypted `refresh_token`, `token_expires_at`, `granted_scopes`, `status`, `connected_at`, `last_synced_at`, `last_error_code`, `disconnected_at`. Physical columns and encryption mechanism to verify. No multiple active senders or SES implementation.

## 6. BC-04.06 — Sequential delivery

### 6.1 Queue contract

Explicit send request validates current revisions, checks available initial and total allowance, reserves capacity and company opportunity atomically, persists independent child delivery operations, returns job IDs. If requested count exceeds remaining allowance, reject request with remaining count rather than silently sending a subset. Batch maximum 10 applies to both generation and send. Workers continue after browser close/logout/restart; authorization is durable, but current eligibility is rechecked before dispatch.

Worker claims next eligible operation using atomic DB claim/lease and fencing token (proposed). Shared workspace/mailbox lock covers initial and BC-05 follow-up sends. No parallel Gmail sends within workspace. Proposed FIFO among eligible jobs, with follow-up scheduling fairness to be defined with BC-05. Global worker capacity configurable. Lease expiry alone must never authorize resending a potentially submitted operation. Mark durable dispatch intent before external call. Enforce configured minimum interval after prior operation; respect provider Retry-After and account restrictions. No attempts to circumvent Gmail policies.

### 6.2 Dispatch pseudocode

```text
claim eligible operation atomically
acquire shared workspace/mailbox sending ownership
revalidate tenant, subscription, quota reservation, qualification,
  current approval, recipient suppression, company reservation,
  mailbox identity, cancellation and provider restrictions
if blocked: pause or cancel safely; release only confirmed unused reservations
persist dispatch intent and stable correlation identifier
submit approved content via existing Gmail adapter
if accepted: persist provider receipt and finalize transaction
if confirmed non-acceptance: mark failed; release/retry according to policy
if ambiguous: mark uncertain; retain reservations; reconcile
release worker ownership; enforce next eligible send time
```

Gmail does not provide a general exactly-once send guarantee. Stable RFC Message-ID and provider identifiers aid reconciliation but do not guarantee deduplication. Search/sync original mailbox using correlation identifiers and verify sender/recipient/content as appropriate. Absence from search alone is not proof of non-delivery. If outcome cannot be established, keep uncertain and require operational resolution; no blind retry.

### 6.3 Delivery states and failure handling

| State/error | Action |
|---|---|
| queued | Durable pending operation |
| sending | Claimed and dispatch intent recorded |
| sent | Gmail accepted, not proof of inbox delivery |
| paused | Temporary restriction; revalidate on resume |
| failed | Confirmed non-acceptance; safe retry if eligible |
| uncertain | Possible acceptance; retain reservation and reconcile |
| cancelled | Confirmed cancelled before dispatch |
| expired token | Coordinated refresh, retry only if safe |
| revoked authorization | Pause, require reconnect |
| rate limit / daily restriction | Respect provider guidance, pause |
| invalid address | Fail, no automatic recipient substitution |
| network timeout / ambiguous 5xx | Reconcile, no blind resend |
| DB failure after acceptance | Recover receipt, never resend initial |
| subscription expiry | Pause undispatched operations |
| opt-out / reply | Cancel applicable pending automation; BC-05 owns reply rules |

### 6.4 Acceptance finalization

Persist actual sent message, Gmail message/thread IDs, sender/recipient snapshot, sent timestamp, operation key; settle initial and total allowance exactly once; settle permanent company restriction; record activity; create durable downstream work for BC-05/06. Use transaction/RPC for local writes where possible; proposed transactional outbox or existing equivalent for recoverable downstream actions. Follow-up initialization idempotent by original outreach/message ID. Failure of downstream processing never resends initial email. Preserve provider receipt even when ancillary metrics fail.

## 7. BC-04.07 — Database persistence

### 7.1 Existing table mapping (audit required)

| Table | Intended use |
|---|---|
| startups / users | Tenant and Founder identity |
| prospects / decision_makers | Company and selected contact |
| campaign_templates | Reusable instructions |
| campaign_deliveries | Evaluate for durable delivery queue |
| campaign_senders | Audit existing sender dependencies |
| mailbox_connections | OAuth connection |
| outreach | Business lifecycle |
| mail_messages | Actual inbound/outbound messages |
| outreach_replies | BC-05 replies |
| email_events | BC-06 tracking |
| usage_events | AI/email accounting |
| activities | Founder history |

Candidate new tables: `outreach_draft_revisions`, `outreach_batches`, and a durable company restriction ledger only if existing structures cannot satisfy their invariants. Do not create redundant tables. The ledger is an additional candidate beyond the two initially discussed, because provider expiry must not erase first-contact history.

### 7.2 Logical data dictionary

All IDs UUID unless existing schema requires otherwise; timestamps TIMESTAMPTZ server-generated; tenant keys NOT NULL; optional fields explicitly nullable. Names below are logical, not executable migrations.

| Entity | Fields and types |
|---|---|
| outreach | id, startup_id, prospect_id, decision_maker_id, icp_id, evaluation_id, template_id (nullable), batch_id (nullable), current_revision integer, status text, created_by, created_at, updated_at, sent_at nullable |
| draft revision | id, startup_id, outreach_id, revision_number integer, subject text, body text, recipient_email text, template_snapshot jsonb, context_snapshot jsonb, generation_settings jsonb, ai_operation_id nullable, prompt_version text, content_hash text, source text (ai/manual), approved_by nullable, approved_at nullable, created_at |
| batch | id, startup_id, created_by, template_id nullable, generation_settings jsonb, requested_count integer, status text, idempotency_key text, created_at, started_at nullable, completed_at nullable |
| delivery operation | id, startup_id, outreach_id, revision_id, mailbox_connection_id, operation_key text, message_type text, status text, attempt_count integer, next_attempt_at, claimed_at, lease_expires_at, fencing_token, dispatch_intent_at, provider_message_id nullable, provider_thread_id nullable, error_code nullable, created_at, updated_at |
| mail message | id, startup_id, outreach_id, mailbox_connection_id, direction text, message_type text, sender_email text, recipient_email text, subject text, body text, gmail_message_id text, gmail_thread_id text, internet_message_id text, in_reply_to nullable, operation_key nullable, sent_at nullable, received_at nullable |
| company restriction | startup_id, normalized_domain or approved durable company key, outreach_id nullable for retained history, state (reserved/contacted), operation_key, first_contacted_at nullable, sequence_completed_at nullable, restriction_reason, created_at, updated_at |

Approval metadata may be separate from immutable revision content; retain approval/revocation history in existing audit infrastructure or equivalent. Store template fields listed in §4 and mailbox fields in §5. Batch progress derived from child statuses, not client counters. Do not cascade-delete permanent restriction when a provider prospect expires.

### 7.3 Constraints and indexes

- Composite tenant foreign keys for prospect, contact, outreach, mailbox, template and child records; selected contact must belong to selected prospect.
- Unique tenant + normalized company key for first-contact reservation; unique tenant + operation key; unique outreach + revision number; unique mailbox + provider message ID; one active mailbox per tenant and Founder; one active default template per tenant.
- CHECK requested_count between 1 and 10, revision >0, attempts >=0, valid status/type enums, nonnegative accounting. Validate actual child count in transactional creation, not only CHECK.
- Proposed indexes: tenant/status/created_at/id for page projections; status/next_attempt_at/id for queue claims; tenant/prospect_id for lookup; mailbox/thread ID for synchronization. Verify query plans and existing indexes before adding.
- RLS and service-role grants consistent with existing architecture; service-role bypass requires explicit tenant predicates in every backend query. No browser service-role credentials.
- Immutable sent message content and immutable revision content; allow tracking/status metadata updates separately. Historical references must not expose deleted provider data beyond permitted retention.

### 7.4 Permanent one-sequence policy

Identity is workspace plus normalized company domain, not ICP, recipient, subscription or transient Hunter ID. Normalize case, IDNA and trailing dot, parse URL host, reject malformed/public suffix-only domains. Do not blindly merge unrelated tenants or companies sharing hosting domains; registrable-domain/subdomain/alias policy needs source and product verification. If no reliable company identity, block initial send pending resolution. Domain changes, mergers and aliases are unresolved identity edge cases; domain matching alone cannot guarantee real-world company identity.

Atomically reserve company key before dispatch. On confirmed Gmail acceptance, mark contacted permanently. On confirmed non-acceptance, allow safe retry of same operation; release reservation only when cancellation/non-acceptance is proven. Uncertain outcome retains reservation. Draft discard before dispatch does not consume opportunity. Completion, positive/negative reply, new ICP, different contact, renewal, reconnect, rediscovery or provider expiry cannot reset contacted state. Normal human replies in existing thread are not new sequences; separate policy for manual replies belongs to BC-05/07. Opt-out suppression applies independently.

Retain only the minimal legally/provider-permitted restriction identity; consider keyed digest if appropriate, with stable key management. Permanent business restriction does not override lawful deletion or provider retention obligations. Resolve retention design before production. Backfill restrictions from verified historical accepted initial messages; ambiguous historical records require reconciliation, not invented acceptance. No destructive migration.

### 7.5 Migration strategy

Audit canonical schema, upgrade history, RPCs, views, grants, retention jobs and existing campaign/outreach dependencies. Map each logical field to existing columns before adding any. Use additive transactional upgrades, backfill verified data, validate constraints, update canonical fresh schema and readiness version consistently. Test fresh and populated disposable DBs, preserve historical messages, existing Gmail connection and AI accounting. Do not rerun fresh schema on hosted populated DB. Hosted execution requires separate approval. Document rollback/forward repair and avoid dropping legacy columns until consumers are proven migrated.

## 8. BC-04.08 — Outreach page and API integration

Retain existing UI, add functional sections only where necessary: eligible prospects, templates, drafts, approved, sending queue, sent, failed, history. Show selected count 0–10, qualification mode, recipient, remaining allowance, per-item progress and blocked reason. Previously contacted companies visible but disabled. Draft editor shows subject/body, actual recipient, evidence context, revision and approval state. Detail view shows initial/follow-up/reply timeline and permanent restriction. No mock production records. Escape untrusted content; do not render raw email HTML. Use targeted polling with cancellation on navigation, bounded server pagination and stable ordering; stop polling terminal jobs. No global workspace load or provider calls on page refresh.

### 8.1 Proposed endpoint contracts

Reuse compatible existing endpoints, including existing sync/send services, rather than create parallel dispatch paths. All routes authenticated, tenant-scoped, validated; state-changing requests use CSRF protection consistent with BC-01 cookie auth. Idempotency key required for external-operation initiation. Examples are proposed.

| Method and path (prefix /api/outreach) | Request / response |
|---|---|
| GET / | cursor, limit, status, search, icpId → items, nextCursor |
| GET /eligible-prospects | cursor, limit, icpId, search → prospect/contact/qualification/eligibility projections |
| GET /:id | outreach, current revision, delivery/sequence status |
| POST /generate | one prospect/contact/ICP, settings, idempotencyKey → 202 job |
| POST /batches | items[1..10], templateId, settings, idempotencyKey → 202 batch |
| GET /batches/:id | counts, child IDs/status/errors, terminal flag |
| PATCH /:id/draft | expectedRevision, subject, body, recipient selection → new revision |
| POST /:id/regenerate | expectedRevision, settings, idempotencyKey → 202 job |
| POST /:id/approve | revisionId, expectedRevision → approval |
| POST /:id/revoke-approval | revisionId → current state |
| POST /:id/send | revisionId, idempotencyKey → 202 delivery |
| POST /batches/:id/approve | explicit revisionIds → per-item results |
| POST /batches/:id/send | explicit revisionIds, idempotencyKey → 202 deliveries |
| POST /:id/cancel | operationId → cancellation result |
| POST /:id/retry | operationId, idempotencyKey → safe retry or conflict |
| GET /:id/messages | cursor, limit → conversation history |
| GET /templates | bounded list |
| POST /templates | validated template fields → created template |
| PATCH /templates/:id | expectedVersion, fields → new version |
| POST /templates/:id/archive | expectedVersion → archived |

Register static routes before dynamic `/:id` routes. Gmail connect/callback/disconnect/status should reuse existing Settings/mailbox endpoints; exact paths pending audit. Proposed list default 25, cap 100; cursor stable created_at + id. Request validation rejects unknown or oversized fields. Proposed subject cap 200 characters, body cap 20,000 characters, instructions cap 2,000; tune after UI/source review. Never accept client-supplied actor/tenant/usage/approval timestamps.

### 8.2 Example request and response

```json
{
  "items": [{"prospectId":"uuid","decisionMakerId":"uuid","icpId":"uuid"}],
  "templateId": null,
  "settings": {"tone":"professional","length":"standard","cta":"discovery_conversation","instructions":""},
  "idempotencyKey":"client-generated-unique-key"
}
```

```json
{
  "batchId":"uuid", "status":"queued", "requestedCount":1,
  "items":[{"outreachId":"uuid","status":"generation_requested"}]
}
```

Idempotency key scoped to tenant and operation; same key/same payload returns original result, same key/different payload returns 409. Error envelope proposed `{error:{code,message,requestId,details}}`; no secrets or raw provider response. 400/422 invalid input, 401 unauthenticated, 403 entitlement/authorization, 404 inaccessible resource, 409 stale revision/duplicate/conflict, 429 rate limit, 503 temporary service unavailable. Async errors stored per child; HTTP 202 is not successful generation or send. Codes include BATCH_LIMIT, NOT_QUALIFIED, ALREADY_CONTACTED, SUPPRESSED, MAILBOX_REQUIRED, MAILBOX_CHANGED, APPROVAL_STALE, ALLOWANCE_EXHAUSTED, AI_BUDGET_EXHAUSTED, DELIVERY_UNCERTAIN.

## 9. BC-04.09 — Usage, security and sending controls

### 9.1 Allowances

| Plan | Initial | Follow-up 1 | Follow-up 2 | Total | API cost cap INR |
|---|---:|---:|---:|---:|---:|
| Trial (15 days) | 200 | 200 | 200 | 600 | 2000 |
| Starter | 100 | 100 | 100 | 300 | 1000 |
| Growth | 200 | 200 | 200 | 600 | 2000 |
| Pro | 400 | 400 | 400 | 1200 | 5000 |

Use BC-07 authoritative plan/subscription records; do not hardcode UI allowances. Trial must be claimed and active. Unclaimed/expired users may access permitted historical records but cannot generate/send. Renewal/reset semantics belong to BC-07 and remain pending; permanent company restrictions never reset.

| Action | AI usage | Initial email allowance |
|---|---|---|
| Manual template/edit/preview/approve/discard | No | No |
| Generate/regenerate | Actual AI invocation | No |
| Gmail accepts initial | No additional AI | One initial and one total |
| Confirmed failed send | No additional AI | Release unused reservation |
| Uncertain send | No additional AI | Hold reservation |

Reserve category and total capacity atomically against active cycle; concurrent operations cannot overspend. Settle once on acceptance; track reservation cycle identity and reconcile even after expiry. Provider cost and quota units are separate; unknown cost not zero. Reuse existing usage accounting/operation-key mechanism after audit. No client-side accounting. Manual replies consume one total unit only. Reserve newly authorized follow-ups against the current active period and settle in-flight receipts against their original period.

### 9.2 Security and operational controls

Tenant isolation, server-side ownership checks, CSRF, bounded request sizes, rate limits on generation/send/OAuth, sanitized content, header injection prevention, encrypted tokens, least privilege, no secrets in logs or AI traces. Validate booking URL from BC-01; no arbitrary URL fetch or meeting scheduling. Suppression checked immediately before dispatch; BC-05 reply synchronization and opt-out handling must cancel pending automation. Race between provider submission and newly received opt-out cannot recall submitted email; minimize by rechecking before dispatch. Log actor, tenant, operation, revision, transition, timestamp, sanitized error and correlation ID. Admin sees aggregates/health, never OAuth credentials or unnecessary private content. Retention and deletion policy must cover drafts, snapshots, logs, messages and restriction ledger. Production sending policy and applicable legal compliance require review; throttling is not a guarantee of deliverability.

## 10. BC-04.10 — Integration and validation

### 10.1 Configuration (proposed names; reconcile existing env)

```env
AI_PROVIDER=ollama
AI_OBSERVABILITY_PROVIDER=langfuse
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=<approved-model>
LANGFUSE_PUBLIC_KEY=<secret-config>
LANGFUSE_SECRET_KEY=<secret-config>
LANGFUSE_HOST=<configured-host>
AI_QUALIFICATION_MODE=icp_fit_only
AI_ICP_FIT_THRESHOLD=70
EMAIL_PROVIDER=GMAIL_API
OUTREACH_BATCH_MAX_SIZE=10
EMAIL_SEND_CONCURRENCY_PER_WORKSPACE=1
EMAIL_SEND_INTERVAL_SECONDS=5
```

Production uses `AI_PROVIDER=openai`, `AI_OBSERVABILITY_PROVIDER=langsmith`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `LANGSMITH_TRACING=true`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT=bluecode-os-production`, full qualification mode (exact enum pending). Secrets server-only; placeholders are not actual credentials. Five-second development interval proposed, production interval/daily limits undecided. Batch maximum and send concurrency are business constraints, not arbitrary tuning knobs. AI worker concurrency, timeout, retry limits, lease duration and global capacity require benchmark and failure tests. Follow-up development timing belongs to BC-05 (one-minute configurable baseline); production timing not decided here.

### 10.2 Integration events / durable contracts

| Contract | Payload minimum | Consumer / idempotency |
|---|---|---|
| Initial accepted | tenant, outreach, actual message, mailbox, provider thread, accepted_at | BC-05; one sequence per original outreach |
| Message persisted | tenant, message ID, direction, type, timestamp | BC-06; dedupe by event/message identity |
| Usage settled | tenant, operation key, category, units, cycle, cost/outcome | BC-07; one terminal settlement |
| Operation status changed | tenant, operation ID, status, sanitized error | BC-08 projections |
| Reply/suppression received | tenant, original thread, contact, reply/suppression identity | BC-05/04; stop applicable pending sends |

These may be service calls with durable outbox/recovery, not a requirement for a separate message broker. BC-05 owns reply analysis and two follow-ups; BC-04 provides shared mailbox dispatch. BC-06 tracks actual events, not inferred opens/delivery. Admin metrics: drafts, generated, approved, queued, accepted, failed, uncertain, tokens, provider costs, allowance consumption, mailbox health; no private content required. All counts derived from persisted records.

### 10.3 Acceptance test matrix (not executed)

| ID | Test and expected result |
|---|---|
| T01 | Owned qualified prospect eligible; unqualified blocked. |
| T02 | Cross-tenant prospect/contact/ICP/template/revision IDs rejected. |
| T03 | One selected contact belongs to prospect; invalid relationship rejected. |
| T04 | Batch sizes 1 and 10 accepted; 0, 11 and duplicate company rejected. |
| T05 | Previously contacted company blocked. |
| T06 | Unclaimed/expired subscription blocks generation/send. |
| T07 | Suppressed recipient blocked at selection and dispatch. |
| T08 | Single AI draft uses correct profile/ICP/contact context. |
| T09 | Batch creates independent personalized drafts, no shared recipient content. |
| T10 | Template create/edit/archive/default persist; old snapshot unchanged. |
| T11 | Ollama actual tokens recorded in DB and Langfuse; trace failure no duplicate call. |
| T12 | Missing intelligence remains unknown; injection/invalid output rejected. |
| T13 | Partial AI failure preserves successful drafts; retry failed child only. |
| T14 | Draft survives refresh/logout/restart. |
| T15 | Manual edit persists new revision without AI charge. |
| T16 | Regeneration creates new revision and accounted invocation. |
| T17 | Content/recipient change invalidates approval; stale revision conflict. |
| T18 | Individual and batch approval authorize exact selected revisions. |
| T19 | Approval alone makes zero Gmail calls. |
| T20 | Concurrent mailbox connects cannot create two active accounts. |
| T21 | Expired access token refresh coordinated; revoked grant pauses. |
| T22 | No OAuth secrets in API/logs/traces/Admin. |
| T23 | Disconnect pauses undispatched work, history retained. |
| T24 | Different mailbox cannot resume old thread. |
| T25 | Actual Gmail IDs and sent content persisted immutably. |
| T26 | Ten approved sends execute sequentially; max active one per workspace. |
| T27 | Initial and follow-up workers share same sending lock. |
| T28 | Double-click/concurrent identical request causes one logical delivery. |
| T29 | Timeout/ambiguous response retains reservation, no blind resend. |
| T30 | Concurrent allowance reservations cannot exceed category or total cap. |
| T31 | Restart before dispatch resumes; restart after intent reconciles. |
| T32 | Partial delivery failure preserves successful children. |
| T33 | Completed sequence cannot start another. |
| T34 | Different decision maker cannot bypass restriction. |
| T35 | Different approved ICP cannot bypass restriction. |
| T36 | Renewal/upgrade cannot reset restriction. |
| T37 | Hunter rediscovery/expiry cannot bypass retained restriction. |
| T38 | Accepted initial creates exactly one BC-05 sequence. |
| T39 | Downstream initialization failure retries initialization only. |
| T40 | BC-06 receives actual message identifiers and dedupes events. |
| T41 | Two-Founder isolation across reads, writes, jobs and Admin boundary. |
| T42 | Admin counts reconcile with persisted usage/messages. |
| T43 | Existing Gmail send/reply/sync regression passes. |
| T44 | Confirmed failure permits safe retry; discarded unsent draft does not consume opportunity. |
| T45 | Production rejects provisional qualification fallback. |
| T46 | Page refresh/filter/search triggers no AI/Gmail dispatch. |
| T47 | Batch over remaining quota rejected with remaining count. |
| T48 | Cancellation/revocation race cannot authorize changed content. |
| T49 | DB failure after Gmail acceptance reconciles without duplicate send. |
| T50 | Fresh and populated migration preserve existing records and grants. |

Use unit tests for validation/state transitions, integration tests with disposable PostgreSQL/PostgREST and mocked provider outcomes, concurrency/fault injection tests, frontend browser tests, and controlled real Gmail smoke test with authorized test recipients only. Record actual provider calls, operation keys, DB rows, usage deltas, tenant checks, network traces (redacted), build/test commands and failures. Mock success does not prove real Gmail behavior. No live sending without explicit test authorization.

### 10.4 Implementation packages

| Package | Scope | Exit evidence |
|---|---|---|
| OUT-01 | Audit source/schema/Gmail/campaign/AI | File/field/route mapping and gap register |
| OUT-02 | Eligibility and permanent restriction | Tenant/concurrency/rediscovery tests |
| OUT-03 | AI context builder | Context fixtures, missing-data and injection tests |
| OUT-04 | Template management | CRUD/version/archive tests |
| OUT-05 | Individual/batch generation | Structured output, partial failure, accounting |
| OUT-06 | Draft revisions and approval | Stale revision and approval race tests |
| OUT-07 | Gmail connection/security | OAuth/refresh/disconnect regression |
| OUT-08 | Sequential delivery queue | Lock, crash, retry, uncertainty tests |
| OUT-09 | Persistence/migrations | Fresh/populated schema and retention evidence |
| OUT-10 | Founder frontend | Targeted API/browser workflow evidence |
| OUT-11 | Usage and reconciliation | Atomic quota/cost and settlement tests |
| OUT-12 | BC-05/06 integration | Exactly-one initialization and event dedupe |
| OUT-13 | Admin projections | Aggregate reconciliation, privacy checks |
| OUT-14 | End-to-end regression | Acceptance matrix with actual results |

Package numbering is a planning breakdown, not a rigid migration order: OUT-09 schema changes must be introduced with the feature packages that depend on them; OUT-11 reservation primitives must exist before any live dispatch. Implement in small reviewed increments, preserve unrelated changes, report blockers, avoid commit/push/deploy without authorization.

## 11. Open decisions and release gates

1. Exact existing physical schema, routes, worker and Gmail capabilities: OUT-01 audit required; this document is not a source-code audit.
2. Production BC-03 triggers, buying signals, intent and final qualification: blocked pending methodology.
3. Gmail OAuth scopes, encryption implementation, provider reconciliation capability and production rate/daily limits: verify before release.
4. Durable company identity, domain aliases and lawful retention after Hunter expiry/deletion: verify provider terms and privacy obligations; do not promise perfect identity matching.
5. Exact AI models, pricing, budgets, prompt version, length bounds, worker limits and retry policy: pending benchmarks and BC-03/07.
6. Subscription renewal, cycle boundaries, manual reply accounting and follow-up reservation policy: BC-07.
7. Follow-up timing, reply classification and stopping behavior: BC-05; no meeting scheduling.
8. Candidate tables, outbox, locking strategy, endpoint names, five-second interval, pagination/validation defaults are proposed engineering decisions, not approved physical implementation.

**Completion status:** BC-04.01–BC-04.10 design discussion complete. Implementation, migrations, source verification and acceptance testing not performed. Production release not approved.

## Schema 38 draft recovery

An explicit Founder request registers the batch and every ordered evaluation/contact selection together before dispatch. The same key with reordered targets or changed settings is rejected. Retry the original request to read committed items, apply confirmed results without a provider and continue eligible unstarted items. Dispatched or uncertain items remain on hold.

Regeneration requires the exact latest unapproved source revision. The application transaction rechecks Founder, entitlement, current lead, approved ICP, contact evidence and domain restrictions. It writes the stored draft, revision, business state and effect marker together. A later manual edit, approval or revocation cannot be overwritten by a stale result. Workspace imports cannot assert AI provenance. Manual review uses `outreach_revision`. Approval and explicit delivery authorization remain separate from generation. See [BC-03](BC-03-ai-intelligence.md#16-schema-38-business-applications).

## Schema 39 draft accounting

Initial generation and regeneration use the same priced claim and fingerprint. Confirmed Ollama or OpenAI fixture output can be applied by bound execution ID without constructing another provider. Recovery preserves ordered selections, manual edits and approval boundaries. Drafting grants no delivery authority. See [BC-03 provider contracts](BC-03-ai-intelligence.md#17-schema-39-provider-contracts).

The runtime checks the raw length of the body, personalization rationale and warnings before trimming, and rejects control characters in the subject. A failed check records measured failed usage before an invalid draft can enter the private confirmed-result store. An incompatible historical request stays pending under the [upgrade contract](BC-03-ai-intelligence.md#compatibility-across-schema-38-and-39).

## Schema 40 local acceptance update

This section supersedes the earlier implementation-status statement, not the
approved design requirements. Initial generation retains the same request UUID
until a complete terminal batch acknowledgement. Duplicate selections are rejected
case-insensitively. Generated and edited text is validated before persistence;
exact current stage-zero approval is required for the Founder send control.
Gmail reconciliation requires a single matching search receipt and exact sent
envelope/thread; malformed receipts fail closed. Conversation refresh hides stale
records until the requested version loads. The database remains authoritative for
approval, entitlement, suppression and delivery claims.

Local fixture regression accepted (OUT01–12, OUT14A/B); see
[development history](../../BLUECODE_DEVELOPMENT_HISTORY.md#bc04-local-acceptance--2026-12-13).
No schema change. Ambiguous mutation failure refresh and dedicated reconciliation
integration coverage remain open, as do live-provider and hosted release gates.
OUT13 Admin is deferred. This is not production authorization.
