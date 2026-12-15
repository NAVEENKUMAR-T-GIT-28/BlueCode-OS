# BlueCode OS — BC-06 Tracking & Analytics

**Low-Level Design | Approved simplified scope | 12 December 2026**

Repository destination: `docs/architecture/lld/BC-06-tracking-analytics.md`

Status: scope approved; implementation pending. This document supersedes the earlier twelve-subsystem analytics proposal. It is a build specification, not evidence of completed implementation.

## 1. Objective and scope

Make the existing Founder Dashboard, Pipeline & Analytics and Reports pages accurate using persisted operational data. Preserve navigation, layout, existing components, PDF export and working Gmail tracking. Reuse targeted APIs, PostgreSQL views/RPCs and usage accounting. No new frontend pages, charts, ICP comparison, recommendation engine, prospect-review feature, meeting integration or universal event table. No new analytics tables or worker are committed. The approved hybrid direction permits precomputed historical statistics only where required for accuracy, retention or measured performance; start with existing queries.

| Package | Deliverable |
|---|---|
| TRK-01 | Existing email tracking regression validation and necessary fixes |
| TRK-02 | Dashboard integration |
| TRK-03 | Pipeline & Analytics integration |
| TRK-04 | Pilot/monthly reports and PDF |
| TRK-05 | Database/API corrections and usage integration |
| TRK-06 | Integration, security and regression validation |

## 2. Source baseline and verified gaps

Static inspection for this document: `BlueCode_APP02_Latest_20261212-105003.zip`. Paths below use repository-relative forward slashes (archive entries use Windows separators). The live Windows checkout and hosted database were not inspected; tests were not executed. Existing tests are not proof of runtime success.

| Source | Observed implementation | Required action |
|---|---|---|
| `frontend/src/pages/Dashboard.jsx` | `useFounderRead('/dashboard?view=founder')`; qualified count reused for high fit; prototype fallbacks | Retain request and layout; correct counts and live fallbacks |
| `frontend/src/pages/Pipeline.jsx` | `useFounderList('/pipeline',{q:search,filter},10)` | Retain pagination/search/filter and authoritative server summary |
| `frontend/src/pages/Reports.jsx` | `/reports?type=...&period=...`; live eligibility gates report article; existing PDF export | Keep gating/export; correct data and periods |
| `backend/src/modules/founder/reads.js` | Tenant-scoped dashboard, pipeline and report routes; dashboard due count uses legacy `follow_ups`; monthly eligibility hardcoded false | Reuse routes; use BC-05 scheduling and BC-07 cycle evidence |
| `backend/supabase/01_schema.sql` | `founder_counts`, `founder_pipeline_rows`, `founder_pipeline_counts`, `founder_report`, `founder_contact_counts` | Correct existing projections and functions |
| `backend/src/modules/outreach/services/message.js` | MIME composition, tracking links/pixel, keyword intent and heuristic bounce classifier | Reuse; do not mislabel keyword results as AI |
| `backend/src/modules/outreach/routes/tracking.js` | Token lookup, observation upsert, GIF/redirect | Reuse; validate deduplication and safe redirect |
| `backend/tests/outreach-email.test.js` | Existing tracking assertions including CLICKED/OPENED | Retain and execute regression suite |

Specific SQL gaps: `founder_counts` uses score >=70 for qualified and status strings for contacted; `founder_pipeline_rows` trusts legacy UI booking/meeting flags and legacy pending follow-ups; `founder_report` joins current prospect inventory, uses current fit/status for historical counts and message creation time for submitted messages. Its sent UNION deduplicates prospect IDs but does not restrict to initial outreach. Reply intent counts can overlap when a prospect has multiple classifications. Correct these rather than adding parallel endpoints. Report route derives pilot end from start+15 days and tolerates a one-minute end difference; replace with authoritative BC-07 entitlement boundaries. Monthly report currently cannot be verified and is locked.

## 3. Dependencies and ownership

- BC-01: authenticated Founder/workspace, approved ICP and booking URL; no automatic trial activation at registration.
- BC-02: unique tenant prospects, discovery and decision-maker facts; provider retention.
- BC-03: authoritative qualification, development ICP-fit-only mode (threshold 70), production methodology pending. Do not label provisional fit as full production qualification.
- BC-04: approved outreach, accepted Gmail messages, immutable sent content, one sequence per company, accounting and duplicate prevention.
- BC-05: reply classification, active sequence deadlines, first and second follow-up execution and termination. BC-06 does not implement sending or AI classification itself.
- BC-07: claimed trial, paid cycle evidence, entitlement and allowance accounting; renewal/reset and historical access policy pending.
- BC-08: Admin-only provider costs and operational diagnostics. No new Admin dashboard feature in this scope.

## 4. TRK-01 — Existing email tracking

Retain `mail_messages`, `mail_observations`, existing outreach delivery service and tracking router. Existing submission vocabulary includes SENDING, SUBMITTED, SEND_FAILED and DELIVERY_UNKNOWN; verify against current checkout before modifying. SUBMITTED means Gmail acceptance, not inbox delivery. Unknown outcome is neither confirmed failure nor success; reconciliation belongs to BC-04. Never resend blindly. Usage settles on confirmed acceptance according to BC-07.

### Open and click contract

`compose()` adds a pixel and rewrites eligible links when a tracking base is configured. Router paths are `/open/:token.gif` and `/click/:token/:link` relative to the existing mount. Verify mount and `PUBLIC_TRACKING_URL` in deployment. The base must be externally reachable HTTPS; localhost cannot establish external tracking. Do not add another tracking provider.

The existing upsert conflict key is `(message_id,event_key)` with `open` or `click:<index>`. Normalize numeric link index before constructing event key (e.g. 0 and 00 must not produce different observations). Validate UUID, stored destination and index; allow only valid HTTP(S) destinations from the stored message, never arbitrary request URLs. Keep no-store/referrer policy and avoid leaking tokens or recipient data in logs. Preserve existing privacy disclosure; pixel proxies and security scanners mean observed opens/clicks are not proof of human engagement. No new engagement panels. If tracking disabled, observation availability is unknown, not confirmed zero. Test valid redirects and persistence failures; avoid blocking a valid stored destination unnecessarily while recording operational failure. This last behavior is a proposed reliability correction, not existing behavior.

### Replies and bounces

`classifyIncoming()` ignores SENT/DRAFT and original Gmail ID, recognizes mailer-daemon/postmaster permanent-failure patterns and recipient replies. Existing keyword classifier returns positive/negative/neutral/unknown. Reuse persistence and provider-ID deduplication; BC-05 owns AI classification and reliable human/automatic reply separation. A genuine reply stops no-reply automation independently of AI availability; permanent bounce or opt-out stops applicable sequence. Temporary failures are not permanent suppression. Count bounce separately from replies. Do not infer meeting booking from a click or reply.

## 5. TRK-02 — Dashboard

Reuse `GET /api/founder/dashboard?view=founder`, `useFounderRead`, `RequestState`, existing cards and activities. `reads.js` currently returns counts, subscription, priorityProspects and activities. Keep compatible keys; extend only where necessary for distinct metrics and pilot period.

| Existing component | Final data definition |
|---|---|
| Welcome / sales brief | Authenticated Founder and saved ICP |
| Prospects in workspace | Current unique real prospect inventory, excluding illustrative records |
| Hot + High fit | Valid current fit score >=70, not final qualification |
| Contacted / in conversation | Distinct current companies with accepted initial outreach; no draft/queue/status-only evidence |
| Follow-ups due | Distinct eligible sequences with due send action at or before now; exclude terminal/paused/replied/suppressed/exhausted sequences |
| Accounts researched | Distinct successful discoveries in claimed trial period; target 50 |
| Qualified accounts | Distinct qualified companies in trial period; target 25; provisional mode explicitly identified |
| Prospects with outreach drafts | Distinct companies with successful draft generation in trial; target 15 |
| Recommended next steps | Existing guidance; derive completion only from available persisted facts; no new review action |
| Priority prospects | Existing Hot ranking, valid real records, score descending and stable ID tie-break; max 3 |
| Recent activity | Latest 4 persisted meaningful activities, stable timestamp/ID ordering |
| Pilot card | Existing targets and authoritative trial status |

Targets are guidance, not guaranteed outcomes or allowance limits. Unclaimed trial has no active period. Completed trial progress excludes paid-period activity. Regeneration does not increase distinct draft-company count. Use actual historical facts; if unavailable, show unavailable instead of reconstructing from current inventory. Keep progress display bounded visually but retain actual counts. No provider calls on page load. No global workspace request.

Minimal compatible response extension (logical, not fixed physical schema): retain `counts.total`, `counts.qualified`, `counts.withDraft`, `counts.contactedStage`, `counts.followUpStage`, `counts.followUpsDue`; add `counts.highFit` and a `pilotProgress` object with status, periodStart, periodEnd, researched, qualified, withDraft where required. `subscription`, `priorityProspects`, `activities` remain. Null denotes unavailable; 0 denotes confirmed absence. Preserve consumers of existing keys and audit before changing semantics.

## 6. TRK-03 — Pipeline & Analytics

Reuse `GET /api/founder/pipeline`, `founder_pipeline_rows`, `founder_pipeline_counts`, `useFounderList`, existing filters (`all`, `positive`, `booking`, `booked`, `contacted`, `followup`), search by company/industry/person and pagination of 10. Backend cap remains 100. Summary is workspace-wide, not calculated from the current page. Stable ordering and tenant filtering required.

| Existing card | Definition |
|---|---|
| Positive replies | Distinct companies with current authoritative positive human reply classification |
| Booking links sent | Distinct companies with accepted outbound message containing the actual booking URL; not merely a saved URL or draft |
| Meetings booked | Unavailable until independently confirmed booking integration exists |
| Follow-ups due | Same eligible due-sequence definition as Dashboard |

### Stage projection

One current stage per eligible company. Existing stages: Ready to contact, Contacted, Interested, Booking link sent, Meeting booked; existing Not interested state remains excluded from active funnel. Use actual evidence, not string substring matching. Negative/opt-out takes precedence over active stages. Meeting booked remains unsupported; do not synthesize. Booking link sent is evidenced by immutable accepted content (including stored original link destinations when rewritten). Interested requires positive classification. Contacted requires accepted initial outreach. Ready to contact requires eligibility under BC-04, not merely absence of other status. Unqualified/unscored companies must not be represented as ready. Preserve existing UI and filters; unsupported booked filter yields unavailable/empty with explanation rather than fabricated counts. A link in the initial email may advance the stage without implying interest. Positive reply card remains independent of booking-link stage.

Existing next actions: prepare outreach, check reply, review follow-up, review neutral reply, share booking link, check booking status, stopped/meeting confirmed where supported. Derive from actual state and do not offer unavailable booking confirmation. No new workflow or automatic booking-link send introduced by analytics. BC-04/05 own actual actions.

Return existing `data`, `pagination`, `summary` envelope and existing row fields. Use nullable unsupported metric/flag where UI supports it; coordinate frontend changes to prevent null being interpreted as false/zero evidence. No mock fallback in live mode.

## 7. TRK-04 — Reports and PDF

Reuse `GET /api/founder/reports?type=pilot|monthly&period=...`, `founder_report`, `allowance_usage`, existing eligibility response, seven sections and PDF export. Legacy period parameter may remain for compatibility but cannot choose an arbitrary window for an official completed-cycle report. Display authoritative period dates in existing controls/labels. No new report types.

| Existing section | Required facts |
|---|---|
| Executive Summary | Researched companies, qualified companies, human replies, meetings unavailable |
| ICP & Targeting Performance | Actual saved/applicable ICP and fit rate; historical profile only when evidence exists |
| Prospect & Decision-Maker Intelligence | Actual discoveries, qualifications and contact records; verified signals only |
| Outreach & Reply Performance | Successful drafts, approved/queued events where available, accepted outreach, classified human replies; existing engagement fields only |
| Meeting Metrix | Requested/booked/attended unavailable unless independently evidenced; no Calendly scheduling integration |
| AI Recommendations & Next Steps | Retain existing guidance, not a new AI call or claim of personalized analysis |
| Usage & Plan Allowances | Actual applicable plan limits and settled usage; no internal provider cost |

### Eligibility

Pilot: unclaimed or active trial locked; completed uncancelled recorded 15-day trial eligible, based on BC-07 actual start/end. Paid: first incomplete cycle locked; completed paid cycle eligible only with authoritative cycle record. Do not unlock monthly report merely because plan is paid or 30 days have elapsed. Access to earned historical reports after cancellation/expiry is pending BC-07 decision. Backend returns no protected summary/usage when locked; frontend keeps existing lock message and disables export. Do not fabricate completed cycles or enable demo bypass in live mode.

### Period and metric rules

Use UTC timestamps and half-open `[start,end)` bounds. For reports, count actual event occurrence in period, not current mutable status or request creation time. Distinguish event totals from unique companies. Drafts count successful creations; if approved/queued historical event evidence absent, show unavailable. Contacted counts distinct accepted initial outreach companies. Reply totals count distinct companies with human replies received in period; classify using one latest authoritative human reply per company within the period for mutually exclusive intent totals (proposed technical definition). Unknown stays unknown. Fit rate = valid fit passes / valid evaluated companies in same cohort; no denominator means N/A. Do not divide unrelated period totals to claim conversion rates. If existing UI shows rates, ensure numerator is a subset of denominator. Open/click counts are observations only; no additional engagement cards. Preserve actual plan allowances applicable to period, not current plan substituted for old cycle.

Existing response envelope: `reportType`, `period:{from,to}`, `eligibility:{pilotReportReady,monthlyReportReady,monthlyReason}`, `summary`, `quota`, `usage`, `selectedPlan`. Preserve compatibility; add availability reason only where required. Do not expose internal costs or private raw provider data.

### PDF

Retain existing Reports.jsx export implementation. Export only eligible loaded report; use same displayed dataset and actual period in filename/title. Prevent duplicate export clicks; handle render errors and reset lock. Test multi-page layout, clipping, headings, page breaks, fonts, logos, numeric consistency and unavailable values. No new PDF service or stored PDF table.

## 8. TRK-05 — Database and API integration

Reuse existing `prospects`, `decision_makers`, `outreach`, `mail_messages`, `mail_observations`, `outreach_replies`, `followup_sequences`, `usage_events`, `activities`, `hunter_requests`, `plans`, `subscriptions`. Audit `email_events` and legacy `follow_ups` dependencies; do not delete or create competing authoritative sources. Reuse `founder_prospect_cards`, `founder_pipeline_rows`, `founder_contacts`, `usage_accounting`, `founder_counts`, `founder_pipeline_counts`, `founder_report`, `founder_usage`, `allowance_usage`. Confirm exact fields in checkout before migration. Actual accepted timestamps must come from persisted provider acceptance evidence; if missing, coordinate BC-04 minimal persistence correction, never substitute creation time silently.

### Minimal hybrid implementation

1. Correct targeted live queries and report queries first. Use existing persisted event facts and bounded date ranges.
2. Verify historical accuracy after Hunter retention and mutable record changes. Current report joins can lose counts after deletion. Do not preserve restricted raw provider data merely for reporting.
3. If existing facts cannot preserve required aggregate history, document the gap, provider retention permissions and minimal aggregate design for approval before adding storage. Until then, affected historical values are unavailable; do not claim historical accuracy is solved. Previously proposed `analytics_daily`, `analytics_report_snapshots`, worker and refresh intervals are deferred, not approved implementation requirements.
4. Measure query plans and add only necessary indexes. No full workspace hydration, per-row provider requests or arbitrary daily aggregation schedule.

### Security and accounting

All Founder reads use authenticated `req.user.startupId`, never client-supplied tenant authority. Scope joins by tenant and relevant identity; preserve service-role-only RPC/view grants and RLS. Public tracking routes use opaque token lookup and do not expose message details. No tokens, credentials, private email bodies or internal API costs in analytics responses. Usage comes from settled authoritative operations, not tracking events; distinguish unknown cost from zero in Admin accounting. Initial/follow-up allowances remain separate. BC-07 owns reservation and settlement; BC-06 only reads. No Hunter, AI or Gmail requests triggered by analytics page loads.

### Migration discipline

Prefer existing functions/views and additive compatible changes. If SQL changes needed, update canonical `backend/supabase/01_schema.sql` and transactional upgrade under `backend/sql-upgrades/`; validate fresh and populated paths, grants, tenant isolation and unchanged unrelated records. Do not rerun full schema/seed on hosted populated database. No hosted migration, commit, push or destructive cleanup without explicit approval.

## 9. TRK-06 — Acceptance tests

All tests below are future acceptance requirements, not executed results.

| ID | Scenario | Expected |
|---|---|---|
| T01 | Existing Gmail accepted send | One accepted record, correct IDs and usage |
| T02 | Duplicate send / uncertain outcome | No duplicate dispatch or false success |
| T03 | Pixel repeated | One unique open observation |
| T04 | Click repeated, including index aliases | One observation per canonical link; correct redirect |
| T05 | Invalid token/index/destination | No arbitrary redirect or data exposure |
| T06 | Tracking disabled | No fabricated engagement |
| T07 | Reply duplicated | One persisted reply identity; no inflated count |
| T08 | Bounce/automatic reply | Not counted as human reply; BC-05 stop rules respected |
| T09 | New workspace | Real zero counts, no demo data |
| T10 | Unscored vs high fit vs qualified | Correct separate semantics |
| T11 | Draft/approval/queue | Contacted count unchanged |
| T12 | Accepted initial | Contacted count increases once per company |
| T13 | Due sequence then reply/pause/send | Due count follows actual eligibility |
| T14 | Draft regeneration | Pilot distinct-company count unchanged |
| T15 | Trial vs paid activity | Pilot progress restricted to trial |
| T16 | Dashboard bounds | At most 3 priority prospects and 4 activities |
| T17 | Pipeline unqualified company | Not falsely ready |
| T18 | Accepted booking URL | Booking-link count; no booked meeting inference |
| T19 | Negative reply | Removed from active funnel |
| T20 | Pipeline paging/filter/search | Stable rows, workspace summary independent of page |
| T21 | Trial unclaimed/active/cancelled | Report locked; no protected dataset |
| T22 | Completed uncancelled trial | Eligible report with exact period |
| T23 | Paid incomplete/unverifiable cycle | Monthly report locked |
| T24 | Completed paid cycle | Eligible report based on BC-07 evidence |
| T25 | Boundary timestamps | No double counting between periods |
| T26 | Multiple reply intents | Consistent unique-company totals |
| T27 | Retention / later state change | Preserve permitted historical facts or explicit unavailable; never silently alter counts |
| T28 | Zero denominator | N/A, no divide-by-zero |
| T29 | PDF locked / ready / export failure | Correct gating, content, error recovery |
| T30 | Two Founder tenants | No cross-tenant data or report access |
| T31 | Founder response inspection | No internal costs, credentials or raw private payloads |
| T32 | Network inspection | Targeted reads only, zero provider calls on page load |
| T33 | Fresh and populated DB upgrades | Compatible schema, grants, data preservation |
| T34 | Existing frontend builds and regression tests | No visual redesign or broken existing workflows |

## 10. Implementation sequence and handoff

Execute one focused package at a time. First capture current branch/status and inspect exact source; preserve unrelated changes. TRK-01 regression baseline before modifications. TRK-05 metric definitions and minimal SQL/API corrections underpin TRK-02/03; integrate Dashboard then Pipeline, then TRK-04 after BC-07 cycle evidence. TRK-06 final end-to-end checks. Each package reports files changed, tests run/results, blockers, schema impact and remaining dependencies. Stop and request approval if new feature, new table, hosted change or destructive action is necessary.

Definition of done: existing three pages display authoritative data, unsupported values explicitly unavailable, reports correctly gated and exported, no demo fallbacks in live mode, existing tracking preserved, tenant isolation and regression tests pass. Full production qualification, automated second follow-up and paid-cycle verification are external dependencies; do not mark their dependent metrics complete prematurely.

## 11. Decisions and limitations

Approved: existing UI only; reuse existing tracking; simplified six implementation areas; hybrid direction only as necessary; no new frontend features. Proposed implementation details: canonical click index, latest reply classification per company within report period, nullable unavailable metrics, compatible pilot progress response extension. Verify these against current checkout and existing consumers. Pending: BC-03 production qualification, BC-05 timing/automation, BC-07 paid activation/renewal/cancellation and historical report access, provider retention permissions and historical evidence gaps. Static archive review only; no runtime tests, code modifications or database migrations performed. This LLD does not authorize new analytics storage or a worker.

### Schema 41 final review clarification

Booking-link counts are distinct prospects with submitted messages matching the current configured URL, not a complete historical count. URL changes can remove earlier matches. Draft and queued historical counts, meeting requests and confirmed bookings remain unavailable; monthly reports remain locked. Report projections are reconstructed from retained records, not immutable historical snapshots. The PDF uses rasterized sections; structural browser acceptance does not establish visual readability. No new storage or historical backfill is authorized.

### Schema 42 actionable follow-ups

AUD-02 arose because the scheduler sets a future inspection time when it promotes a sequence to due. Schema 42 uses `public.followup_actionable(public.followup_sequences)` in the Founder queue and pipeline view. The dashboard and pipeline summaries derive due counts from that view. A due stage 1 or 2 can require review even when `next_at` is in the future. Approval without send authorization remains actionable. Active leases, retry backoff, blocked synchronization, outstanding send authorization, inconsistent stage history, missing eligible recipients, stopped outreach, replies, bounces and suppressions exclude the row. Review eligibility does not grant delivery rights.

The local schema 42 fixtures compare the computed field and both summaries on the same persisted sequence. Browser checks use fixture responses. Hosted PostgREST field discovery and real-provider workflows remain separate verification steps. AUD-03 through AUD-05 remain open.
