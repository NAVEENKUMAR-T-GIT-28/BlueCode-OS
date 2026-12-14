# BC-05 — Follow-up & Reply Management

## Approved email accounting policy — 13 December 2026

Each outgoing submission requires explicit Founder authorization and active entitlement. Reserve one total email unit. Initial, F1 and F2 also reserve their own category. A manual reply in an existing conversation consumes only the total. Receiving a reply consumes nothing. Settle once on Gmail acceptance. Retain uncertain reservations. A newly authorized follow-up uses the current period after renewal. Reconcile earlier reservations against their original period.

Only the server may apply a verified Gmail direct incremental cost of ₹0 for the configured project. Block live dispatch if pricing is unknown. Account separately for AI and infrastructure. The plan catalog is unchanged.

**Low-level design | 2026-12-12 | Implementation baseline**

Repository destination: `docs/architecture/lld/BC-05-followup-reply-management.md`

## 1. Purpose and scope

Manage at most two follow-ups after an accepted initial outreach message. Automate scheduling, Gmail reply monitoring, eligibility, reply classification and termination; require Founder actions for generation, editing, approval and sending. This supersedes all earlier automatic generation and automatic sending proposals, including references in BC-04 and BC-06. Preserve the existing Follow-ups page and share BC-04 delivery, tracking and accounting. No new pages, sequence builder, scheduling UI, automatic replies or meeting scheduling. No new database tables committed.

## 2. Current source comparison

Static inspection of `BlueCode_APP02_Latest_20261212-105003.zip` in this turn covered the following files. Runtime behavior has not been tested.

| Source | Observed behavior | Required change |
|---|---|---|
| `backend/src/modules/followups/config.js` | Two delays, first and final; development defaults 60 seconds, production defaults 3 days | Add independent second delay; require explicit production configuration |
| `backend/src/modules/followups/workflow.js` | New → waiting → due; approved stage calls `io.deliver`; stage >=2 or expired review completes sequence | Remove worker-triggered delivery and review expiry; implement second due stage and final check |
| `backend/src/modules/followups/routes.js` | Authenticated list, detail, automation status and PATCH approve/edit/pause/resume/cancel; first-body only, stage 1 restriction | Support both stages, explicit generation and send; approval never sends |
| `frontend/src/pages/FollowUps.jsx` | Two stage tabs, All/Queued/Paused/History filters, Manage details, editable bodies, approval, pause/resume/cancel; hardcoded 3/5 business days; loads all pages then slices 20 | Retain layout; add required Generate and Send actions within existing editor, use configured timing, fix second-stage actions and truthful notices; use bounded server pagination where compatible |

Existing PATCH uses workspace, stage, status, approved and lease predicates for concurrent updates. Preserve concurrency protections and strengthen them for exact draft revision authorization. Existing detail reads messages and observations but does not select message body; obtain actual sent content through a tenant-scoped backend projection. Existing frontend approval notice says no email sent, while workflow can deliver after approval: resolve this mismatch explicitly.

Implementation audit targets (not freshly inspected here): `worker.js`, `fields.js`, `signals.js` in the followups module; `backend/src/modules/outreach/services/delivery.js`; centralized AI registry; canonical schema and upgrades; `backend/tests/followup-worker.test.js`, `backend/tests/followups.test.js`, `frontend/tests/followup-regression.mjs` (archive paths confirmed). Verify actual provider and database contracts before editing.

## 3. FUP-01 — Lifecycle and scheduling

### Configuration

```env
FOLLOWUP_ENABLED=true
FOLLOWUP_1_DELAY_SECONDS=60
FOLLOWUP_2_DELAY_SECONDS=60
FOLLOWUP_FINAL_CHECK_DELAY_SECONDS=60
```

Seconds retained for compatibility; development defaults represent one minute each. Production values are intentionally undecided and must be supplied by the operator. Validate positive bounded integers at startup. Do not silently substitute development values in production. Persist absolute deadlines calculated from actual Gmail acceptance timestamps. Configuration changes apply to newly scheduled deadlines; existing deadlines remain stable unless an explicit migration is approved (proposed technical default).

### State transitions (logical, map to existing schema)

| Event | Result |
|---|---|
| Initial Gmail acceptance | Create exactly one sequence; stage 1 waiting; deadline = accepted time + delay 1 |
| Stage 1 deadline, successful sync, no reply | Stage 1 due; wait for Founder indefinitely while eligible |
| Founder generates/edits/approves | Remain due; draft state changes only |
| Founder sends, Gmail accepts | Persist first message; stage 2 waiting; deadline = first acceptance + delay 2 |
| Stage 2 deadline, successful sync, no reply | Stage 2 due; wait for Founder |
| Founder sends second, Gmail accepts | Final waiting stage; deadline = second acceptance + final delay |
| Final deadline, successful sync, no reply | completed_no_reply; clear next action |
| Genuine reply at any stage | Stop sequence; cancel pending unsent work |
| Permanent bounce or opt-out | Stop and apply existing suppression rules |
| Temporary restriction or failed sync | Block dispatch; preserve draft and sequence |
| Founder cancels | Terminal cancelled; never restart |

Worker may inspect, mark due, pause, stop or complete. It must not generate or deliver follow-up content. A delivery worker may execute only a durable explicit Founder Send request. No review deadline may skip a stage because the Founder has not acted. Separate due timestamp from next polling/lease timestamp to avoid busy loops. Use durable claims and bounded retry/backoff; restart/logout must not lose state. Continue monitoring due, paused and terminal conversations where permitted; late replies update conversation and analytics but never restart automation.

Example: initial accepted 10:00; first due 10:01; Founder sends at 10:10; second due 10:11; Founder sends at 10:20; final check 10:21. Actual send times, not draft or approval times, determine deadlines.

## 4. FUP-02 — Founder-driven content generation

Use centralized BC-03 AI engine and BC-04 draft lifecycle. Proposed workflow key `outreach.followup.generate`; confirm naming against registry. Development Ollama/Langfuse; production OpenAI/LangSmith. No provider call on page load, timer expiry, approval or edit.

Generation context is assembled server-side: Founder name/designation, startup product/value proposition, selected ICP and qualification evidence, prospect and original recipient, original accepted email subject/body, accepted first follow-up for stage 2, tone and relevant booking link. Use actual sent content, not superseded drafts. Missing evidence remains unknown; do not fabricate signals or promises. Treat external text as untrusted data, not instructions. Never expose mailbox credentials to AI.

First follow-up: concise contextual reminder. Second: polite final reminder, avoiding repeated claims. Preserve conversation subject and recipient. Use BC-04 output validation, content sanitization and accounting. Return validated draft and warnings; do not send on generation success. Generation and regeneration consume AI usage only. Edit does not call AI. Approval binds exact revision, recipient, subject and body; any edit or regeneration invalidates approval. Persist stage-specific drafts; preserve historical accepted content. Failed generation leaves existing valid draft intact. If reply arrives during generation, do not make the result sendable.

## 5. FUP-03 — Shared delivery and tracking

Use BC-04 Gmail service, same original mailbox, recipient and thread ID; preserve appropriate In-Reply-To and References headers. Each accepted follow-up has its own message identity and tracking token. No new mail provider or tracking router.

Dispatch checks: authenticated workspace ownership; active entitlement; correct due stage; prior accepted message; approved exact draft; original mailbox connected; no suppression, reply or permanent bounce; remaining category and total allowance; no prior accepted or unresolved submission for this stage. Synchronize Gmail immediately before dispatch; failed sync blocks send. A reply can still arrive between final check and provider acceptance; do not claim this race is eliminated. Stop subsequent work when detected.

Use shared workspace sequential queue (one active send across outreach and follow-ups), durable operation identity and atomic reservation. Duplicate clicks must resolve to existing operation. On acceptance persist provider identifiers, actual submission timestamp, immutable sent content, settle usage and advance sequence idempotently. Confirmed failure releases reservation and permits safe retry of same stage. Uncertain outcome retains reservation and blocks blind resend until reconciled. If persistence fails after provider acceptance, recover without redispatch. Different mailbox cannot resume original thread. Disconnect pauses; same mailbox reconnect may resume after eligibility checks.

| Allowance | Trial | Starter | Growth | Pro |
|---|---:|---:|---:|---:|
| Initial | 200 | 100 | 200 | 400 |
| First follow-up | 200 | 100 | 200 | 400 |
| Second follow-up | 200 | 100 | 200 | 400 |
| Total sequence emails | 600 | 300 | 600 | 1200 |

Charge category and total only on confirmed Gmail acceptance, using BC-07 entitlement period. Do not transfer unused category allowances. AI costs follow shared accounting and internal cap. Manual conversation replies require active entitlement and consume one total unit only. Incoming replies are free. Batch actions are not committed: preserve existing individual interaction; only reuse batch capabilities if already supported and confirmed, never exceed BC-04 limit of ten.

Reuse open/click/bounce/reply tracking. Gmail acceptance is not inbox delivery; tracking observations do not prove human engagement. Calendly clicks do not establish bookings.

## 6. FUP-04 — Reply detection and management

Reuse Gmail synchronization. Persist incoming message and deduplicate by mailbox/provider identity before classification. Stop pending follow-ups immediately on genuine recipient reply, independently of AI success. Distinguish permanent bounce, temporary delivery notification, opt-out and automatic response from human reply. For ambiguous automatic responses, block dispatch until safely resolved; do not count as human replies. Apply existing suppression for opt-out and permanent bounce.

Proposed AI workflow `outreach.reply.classify`: original conversation and latest incoming reply → positive, negative or neutral intent plus brief explanation; unknown/pending if failure. Validate structured output. Preserve original message and classification source; do not label legacy keyword results as AI. Automatic classification is a proposed requirement consistent with earlier core flow, not separately confirmed in latest discussion. Retry safely within AI cap, without reprocessing the same successful operation. Positive updates Interested; negative updates Not interested; neutral remains for Founder review. No automated reply generation or sending. Founder reads/responds through existing conversation interface; sharing Calendly is manual. No meeting booking integration.

## 7. FUP-05 — Integration and validation

### Existing frontend

Retain stage tabs, filters, details, existing prospect link, pause/resume/cancel and history. Show actual deadline, previous accepted email, current draft and stage. Add only required Generate/Regenerate and Send controls inside existing editor; reuse Outreach approval/edit components where practical. Waiting rows cannot send. Due rows can generate; only approved current draft can send. Disable actions while pending, show errors and refresh authoritative state after mutation. No mock fallback. Replace hardcoded business-day copy with configured intervals or actual deadline. Distinguish waiting, due, sent, stopped and completed; do not infer state from arbitrary prospect strings. No new navigation. Page reads do not call AI or send email.

### API contract (logical proposal, adapt existing routes)

| Method/path under `/api/follow-ups` | Responsibility |
|---|---|
| GET `/automation/status` | Actual stage counts, configuration and next deadline |
| GET `/?stage=1&view=all&limit=20&offset=0` | Bounded tenant-scoped list; retain compatible filters |
| GET `/:id` | Sequence, previous sent context, draft and replies |
| PATCH `/:id` | Existing edit/approve/pause/resume/cancel; stage and revision validation |
| POST `/:id/generate` | Explicit generation/regeneration, stage and idempotency key |
| POST `/:id/send` | Explicit send of approved revision, stage and idempotency key |

New route names are candidates; prefer existing shared BC-04 actions if compatible. Server derives workspace from authenticated session. Validate UUID, stage, revision, bounded text and operation identity. Return conflict for stale state, restriction reason for blocked operation and durable operation status for queued/uncertain work. Never trust client-supplied recipient or provider identifiers as authorization.

### Persistence

Reuse `followup_sequences` for stage, deadlines, original association, first/second acceptance and terminal reason; `follow_ups` only after auditing legacy dependencies; `outreach` for original sequence association; `mail_messages` for actual content and provider identities; `mail_observations` for tracking; `outreach_replies` for intent; `usage_events` for accounting; `mailbox_connections` for sender; `activities` for meaningful Founder history. Reuse BC-04 draft revision and durable operation mechanisms. Verify actual column names and constraints before migration. No new table committed. Enforce one permanent sequence per workspace/company under BC-04 restriction, unique accepted message per sequence stage, tenant-safe references, atomic transitions and immutable sent content. Preserve RLS and service-role backend scoping. If schema changes needed, update canonical schema and transactional upgrade; test fresh and populated databases. No hosted migration without approval.

### Cross-system contracts

BC-01 authenticates Founder; BC-02 supplies prospect/contact; BC-03 supplies qualification and AI; BC-04 owns approval, delivery, tracking and permanent sequence restriction; BC-06 counts accepted first/second messages and actual due sequences, not drafts; BC-07 owns entitlement and usage; BC-08 receives existing operational aggregates only, no private message bodies or tokens. Update BC-06 LLD references that imply automatic sending. Existing report structure unchanged.

### Acceptance tests (not executed)

1. Initial acceptance creates exactly one sequence; failed or uncertain initial does not create duplicate.
2. All three development delays are configurable; invalid config rejected.
3. First deadline marks due without AI generation or delivery.
4. Due stage persists beyond old review deadline.
5. Opening page triggers no generation or sending.
6. Explicit generation uses actual accepted original content.
7. Second generation includes accepted first follow-up.
8. Editing/regeneration invalidates approval; stale approval rejected.
9. Approval alone never sends, including worker restart.
10. Explicit Send uses original recipient/mailbox/thread.
11. First acceptance schedules second from actual timestamp.
12. Second acceptance schedules final check; no third follow-up.
13. Final check completes only after successful sync.
14. Genuine reply stops due/draft/approved/queued work before dispatch when detected.
15. Permanent bounce and opt-out stop sequence; automatic responses excluded from human reply count.
16. Positive/negative/neutral classification and unknown on failure; original reply preserved.
17. Duplicate reply synchronization does not inflate metrics or AI operations.
18. Duplicate Send and concurrent workers do not duplicate submission.
19. Confirmed failure permits safe retry; uncertain submission blocks blind retry.
20. Entitlement, category/total allowance, AI cap and mailbox restrictions enforced.
21. Shared workspace sequential delivery across initial and follow-ups.
22. Tracking token, open/click observations and bounce handling regressions pass.
23. Accepted messages settle usage once; drafts and approvals do not consume email allowance.
24. Pause/resume/cancel and worker restart preserve state; terminal sequence cannot restart.
25. Two-Founder tenant isolation for all reads and mutations.
26. Existing tabs, filters, history, editor and responsive layout work; timing copy is truthful.
27. Dashboard, Pipeline and Reports reflect actual accepted messages and due sequences.
28. Fresh and populated schema validation if migrations are needed; existing outreach regression tests pass.

## 8. Implementation order and completion gate

FUP-01 audit and correct scheduler first (remove implicit send); FUP-02 integrate draft generation and revisions; FUP-03 connect explicit dispatch and accounting; FUP-04 integrate reply classification and stopping; FUP-05 connect existing UI and run regression suite. Do not enable live sending until explicit-send and duplicate protection tests pass. Use local development fixtures and controlled Gmail test recipients; do not send real customer mail without authorization.

## 9. Decisions and limitations

Confirmed: Founder-driven generation and send, same Outreach approval model, shared delivery/tracking, two follow-ups maximum, env-driven minute-scale development, existing UI only, combined integration/validation package. Production timing remains user-configurable and undecided. Batch support not approved as new functionality. Automatic AI classification remains proposed; confirm before implementation. See the schema 38 section below for the implemented recovery scope. Hosted acceptance remains open. Proposed API names, configuration-change semantics and ambiguous automatic-response handling are technical defaults subject to verification. This LLD is the implementation baseline, not a claim that BC-05 is already complete.

## Schema 38 follow-up recovery

The Founder queue retains a request UUID in tab-local session storage scoped to workspace, Founder, sequence, stage, source revision and generation epoch. An explicit same-tab retry after a refresh or ambiguous response reuses it. Storage loss can prevent automatic identification of that request. A confirmed result is applied without inference. The stored body, new unapproved revision, sequence pointer and application marker commit together.

The source includes the original submitted conversation, prior stage where applicable, current recipient, sequence epoch and mailbox identity. A pause fences earlier requests even before a first revision. Resume preserves editable content and copies approved history into an unapproved revision without restoring send authority. Credential rotation preserves identity. Disconnect or explicit replacement, including the same address, invalidates pending generation. Applied effects remain readable under the existing authorization rules.

Reply, bounce, opt-out, suppression and mailbox eligibility are rechecked. Direct body, revision, approval and send-pointer changes are restricted. Manual actions use `followup_action`. Worker scheduling and observed stops remain available. Delivery advancement requires evidence of the exact submitted revision. See [BC-03](BC-03-ai-intelligence.md#16-schema-38-business-applications).

## Schema 39 follow-up accounting

The original request and lifecycle fences still control recovery. A synthetic paid execution with one cached input token survived a lost settlement acknowledgement and reload with a single applied revision. Recovery creates no new AI charge or send permission. Suppression, reply, mailbox and current entitlement checks remain in force. See [BC-03 provider contracts](BC-03-ai-intelligence.md#17-schema-39-provider-contracts).

Stage 1 uses the submitted original message. Stage 2 also requires the submitted first follow-up with the same thread, sender and recipient. Replaying a committed request returns its revision without a provider call. A later manual edit requires separate exact-revision approval and explicit send authorization. See [consumer integration](BC-03-ai-intelligence.md#18-local-mvp-consumer-integration).

## Local acceptance (2026-12-14)

Owner verification covers durable same-request generation recovery, exact revision review, explicit send, pause/resume, reply termination, malformed incoming headers and uncertain Gmail acknowledgement recovery. Both disposable schema 40 installation paths passed stage-specific authorization and original-period accounting. Rendered browser fixtures passed ten scenarios; they simulate API persistence and do not prove live delivery. Page action locking is local to the mounted page; cross-tab and ambiguous mutation refresh remain integration review items. No schedule, allowance or schema changes were introduced.

## Schema 42 rejection recovery and due review

AUD-01 identified a mismatch between two exception strings and a missing restart path for SEND_FAILED. After Gmail rejects a submission with the existing 400, 401, 403, 404 or 429 classification and settlement succeeds, the submission service signals a definitive rejection. A worker recovering the same revision reads the stored failure before any Gmail synchronization. Absent proof of failed settlement, ambiguous delivery stays held for receipt reconciliation.

The lease holder pauses the due sequence. The database guard requires the matching message, claim, revision, failed zero-unit ledger entry and provider rejection proof. It retires the occupied stage request key by appending `:rejected:<message UUID>` as part of the same transaction that clears approval and send authority. The message, revision, claim, ledger operation and original subscription period remain recorded. The general prohibition on cancelling claimed reservations remains in place. The Founder may cancel the paused sequence or resume into a new unapproved revision. Resubmission requires fresh approval, explicit send and a new reservation.

AUD-02 separates the worker's next inspection from due review. The API uses the schema 42 computed field for due filtering and exposes it as `actionable` on queue rows. All-stage browsing retains paused, pending and historical rows. See [BC06 eligibility](BC-06-tracking-analytics.md#schema-42-actionable-follow-ups). Local worker tests cover rejection, lost acknowledgement and uncertainty. Chrome fixtures cover blocked controls and paused recovery. Real Gmail and hosted integration remain unverified.
