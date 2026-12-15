# BlueCode OS — Known issues and temporary MVP mechanisms

## KI-001 — Temporary Founder-supplied evidence qualification

**Status: OPEN — production blocker.**

**Introduced:** Phase 10A.6 Patch 1 (schema 42). Patch 2 adds schema 43 recovery for local development only.

Hunter Discover returned company names and domains but the ten saved observations lack industry, location, employee band, legal company type and description. Founder-supplied facts and a citation URL are staged separately from the original observation. A citation is not independent verification. Manual evidence entry is a temporary development mechanism, not automated enrichment or verified buying intent.

The existing `begin_fit_evaluation` / `reserve_fit_snapshot` SQL contract builds server-owned snapshots and rejects duplicate evaluations for the same prospect, ICP revision and scoring/prompt version. Recovery must preserve these protections, historical snapshots, tenant ownership, subscription accounting and request idempotency. Do not bypass the contract through client-supplied scores or direct evaluation writes.

### Required safeguards for schema 43

- Explicit development-only gating; production must reject provisional qualification.
- Preserve original Hunter observations and evidence provenance; distinguish Founder-supplied facts from independently verified evidence.
- Keep threshold 70, mandatory restrictions and final lead score NULL in ICP-fit-only mode.
- No new Hunter requests, paid contact lookups or email delivery without separate authorization.
- Validate fresh installation and populated schema 42 upgrade, replay, concurrency, ownership, accounting and actual Founder UI recovery before acceptance.
- Reference KI-001 in migration comments, affected backend and frontend code, development history, implementation plan and release notes when Patch 2 is implemented.

### Closure criteria

Replace the temporary mechanism with approved evidence acquisition, provenance and freshness rules; implement the deferred intelligence methodology; validate production qualification, accounting and end-to-end behavior; remove or explicitly retire temporary development paths. Record the replacement migration, tests and acceptance decision here. Do not delete this record when resolved; mark it CLOSED with evidence.

### Current verification limits

Patch 1 save and retrieval after refresh were observed in the Founder UI. On December 14, 2026 schema 43 passed populated upgrade and fresh disposable tests including concurrent recovery, tenant isolation, immutable history, rollback and exactly-once accounting. The interrupted discovery fixture now cancels its own third lease after its recovery assertions so it cannot consume a later ownership claim. Hosted cutover and live Founder qualification require separate verification. The original schema 42 session did not support Patch 2. The December 15 local acceptance database reports schema 46.


## RC1 Outreach and Gmail Acceptance

Recorded: 2026-12-15

| Issue | Priority | Status / Decision |
|---|---|---|
| Abandoned OAuth attempt requires manual cancellation | Medium | Open - add Founder cancellation workflow |
| AI-generated unsupported factual claims | High | Open - mandatory Founder review |
| Duplicate CTA in generated drafts | Medium | Open - refine generation boundaries |
| Gmail OAuth redirect mismatch | Medium | Resolved - canonical callback configured |
| Gmail delivery acceptance | Current | Passed - actual recipient inbox verified |
| Incoming Gmail reply detection | Current | Passed - actual reply displayed in Mail Activity |
| Email accounting and follow-up suppression | Verified locally | One confirmed initial unit, one reply, no pending send or due follow-up. See Phase 10 audit below. |
| Historical employee-band mismatch | Open | Normalization now handles equivalent labels. Old failed evaluations remain immutable. No historical repair or broadened recovery. |
| ICP relevance | Open | Local model reliability is unresolved. Retain prompt and scoring v1, threshold 70, null final production scores in fit-only mode. |
| RC1 acceptance workspace contains a synthetic downstream fixture | High | The qualified company and its contact are fixture data. Preserve the records. Do not claim real Hunter-to-qualified-lead acceptance or use these totals for commercial calibration. |

### Controlled acceptance evidence

- Local Founder development environment.
- Hunter remained locked.
- Gmail delivery restricted to approved test recipient.
- Ollama outreach generation completed.
- AI usage: 461 input, 195 output, 656 total tokens.
- Founder reviewed, revised and approved the draft.
- Gmail accepted the email at 08:01:00.
- Actual recipient inbox receipt verified.
- Incoming reply recorded at 08:01:34.
- Gmail thread synchronization succeeded.
- The read-only Phase 10 audit confirmed one accepted submission and stopped follow-ups.
- Production delivery is not authorized by this acceptance.
