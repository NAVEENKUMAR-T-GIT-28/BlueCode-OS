# BC-07 — Subscription & Billing Management

## Approved email accounting policy — 13 December 2026

Each outgoing submission requires explicit Founder authorization and active entitlement. Reserve one total email unit. Initial, F1 and F2 also reserve their own category. A manual reply in an existing conversation consumes only the total. Receiving a reply consumes nothing. Settle once on Gmail acceptance. Retain uncertain reservations. A newly authorized follow-up uses the current period after renewal. Reconcile earlier reservations against their original period.

Only the server may apply a verified Gmail direct incremental cost of ₹0 for the configured project. Block live dispatch if pricing is unknown. Account separately for AI and infrastructure. The plan catalog is unchanged.

**Project:** BlueCode OS  
**Document:** Low-Level Design (LLD)  
**Status:** Design baseline; implementation pending  
**Date:** 2026-12-12

## 1. Objective and scope

Provide centralized subscription lifecycle, entitlement and usage enforcement for the Founder application and operational visibility for Admin. Preserve existing frontend pages, database accounting and modular monolith architecture. PayU is the selected future gateway; live payment processing is excluded from this release.

| Package | Scope |
|---|---|
| SUB-01 | Trial activation and empty-state access |
| SUB-02 | Disabled PayU infrastructure foundation |
| SUB-03 | Allowances and usage enforcement |
| SUB-04 | Activation, renewal, expiry and cancellation |
| SUB-05 | Frontend, database integration and validation |

## 2. Plan configuration

The existing plans table is authoritative. The following values are the agreed product baseline; verify actual seed and hosted values before implementation.

| Resource | Trial | Starter | Growth | Pro |
|---|---:|---:|---:|---:|
| Price (INR) | 0 | 5000 | 10000 | 15000 |
| Duration | 15 days | Monthly | Monthly | Monthly |
| Founder accounts | 1 | 1 | 1 | 1 |
| ICP capacity | 3 | 1 | 3 | 10 |
| New prospects | 400 | 200 | 400 | 800 |
| Qualified leads | 200 | 100 | 200 | 400 |
| DM searches | 200 | 100 | 200 | 400 |
| Initial emails | 200 | 100 | 200 | 400 |
| First follow-ups | 200 | 100 | 200 | 400 |
| Second follow-ups | 200 | 100 | 200 | 400 |
| Total emails | 600 | 300 | 600 | 1200 |
| Internal API cost cap (INR) | 2000 | 1000 | 2000 | 5000 |

Internal costs and caps are Admin-only. Founder APIs expose customer-facing limits and usage, never internal cost fields. Do not duplicate plan constants in UI components.

## 3. SUB-01 — Trial activation and access

### 3.1 Lifecycle

Registration → onboarding → Dashboard trial offer → explicit claim → active 15-day trial → expiry or cancellation → optional future paid activation.

Registration and onboarding do not start the trial. The Founder can dismiss the Dashboard offer and claim from Plans & Billing later. The trial starts at the server-recorded claim timestamp, lasts 15 days, requires no payment and cannot automatically convert to paid. A cancelled or expired trial cannot be reclaimed. Trial eligibility is durable per workspace, not dependent on current subscription status.

### 3.2 Claim transaction

Authenticate Founder from the server session; derive workspace ownership, never trust a supplied tenant ID. Lock the workspace or equivalent entitlement record. Validate onboarding completion, absence of previous trial claim and absence of conflicting entitlement. Resolve trial plan from the database. Atomically create the period and record claim/activity. Concurrent or repeated requests must return the existing claim or a stable conflict without creating another trial. Preserve trial history on cancellation. Exact RPC and constraints depend on source audit.

### 3.3 Page access

| Page | Unclaimed workspace |
|---|---|
| Dashboard | Empty actual metrics and trial offer |
| ICP | Initial ICP setup, editing and approval allowed |
| Prospects | Empty state; discovery disabled |
| Decision Makers | Empty state; search disabled |
| Leads | Empty state; qualification disabled |
| Outreach | Empty state; generation and sending disabled |
| Follow-ups | Empty state; generation and sending disabled |
| Pipeline & Analytics | Empty state; no fabricated metrics |
| Reports | Eligibility message; no fabricated report |
| Plans & Billing | Plan listing and trial claim |
| Settings | Account, company and booking-link configuration |

All existing navigation remains accessible. No mock data in real Founder workspaces. Distinguish loading, empty, restricted and error states. No page-open Hunter or AI calls. Contextual messages should explain how to activate the trial or renew. Expired workspaces retain actual historical data rather than replacing it with empty states. Apply retention rules independently.

## 4. SUB-02 — PayU foundation

```env
PAYMENT_ENABLED=false
PAYMENT_PROVIDER=PAYU
```

Logical architecture: existing Plans & Billing → billing service → provider interface → disabled PayU adapter → future verified payment confirmation → subscription activation service.

Proposed module boundaries (reuse existing equivalents): subscriptions routes/service/entitlement/lifecycle; billing routes/service/config/providers/provider and payu. Do not add redundant modules merely to match these names.

Define provider-independent contracts for future payment initiation and verified confirmation. The disabled adapter must fail closed; enabling an environment flag alone must not permit unimplemented payment processing. Plan selection is not payment confirmation. No fake successful transactions, public activation bypass, live checkout, webhook endpoint accepting unverified events, merchant secrets or payment-specific tables are required now.

Future integration must verify provider authenticity and transaction status server-side, match workspace, plan, amount and currency to an immutable server-created order, and enforce unique payment references and idempotent activation. Exact PayU API, signature/hash requirements, callbacks, tax treatment and reconciliation are deferred until integration. Do not assume a browser redirect proves payment.

## 5. SUB-03 — Centralized entitlement and accounting

### 5.1 Logical service contracts

- resolveEntitlement(workspaceId, serverTime): active period, plan, customer limits and internal enforcement policy.
- checkOperation(workspaceId, operationType, requestedUnits): eligibility, remaining units and stable restriction reason.
- reserveOperation(workspaceId, operationKey, operationType, units, estimatedCost): atomic reservation bound to the current period.
- settleOperation(operationKey, outcome, actualUnits, actualCost): idempotent terminal settlement.
- reconcileOperation(operationKey, providerEvidence): resolve uncertain dispatch without blind retry.

Names are illustrative, not verified existing functions. Reuse existing usageOperation and accounting infrastructure after source inspection. Entitlement checks apply at request acceptance and immediately before external dispatch, including worker jobs. Read-only requests must not trigger provider calls.

### 5.2 Resource semantics

Founder accounts and saved ICPs are capacity limits. Prospects, qualified leads, DM searches and email categories are period-based consumption. Unique newly discovered companies and newly qualified prospects count once under the agreed deduplication rules. A completed eligible company-level DM search consumes its search allowance, not one unit per returned person. Gmail acceptance consumes the appropriate email category and total email allowance. Generation and regeneration consume attributable AI resources, not email allowance. Editing and approval do not consume provider resources.

Provider cost is separate from product units. A Hunter request returning no new companies may still incur cost. Failed operations may incur cost. Unknown cost must not be represented as zero. Local AI provider cost and infrastructure cost must be distinguished. Exact pricing, estimation and unknown-cost policy require source and provider verification.

### 5.3 Reservation algorithm

1. Resolve active subscription using server time and tenant ownership.
2. Validate operation eligibility, category limit, aggregate email limit where applicable and internal cost policy.
3. Atomically reserve units and estimated cost using a unique operation key; include outstanding reservations in remaining capacity.
4. Revalidate before dispatch; if expired or cancelled before dispatch, release unused reservation.
5. Dispatch once and persist provider evidence.
6. On confirmed success, settle actual units and cost; on confirmed failure, release unused units while retaining incurred cost.
7. On uncertain outcome, retain reservation and reconcile; never blindly resend or repeat a provider request.

Use transactional database enforcement rather than a read-then-write race. A provider response arriving after a period boundary settles against its original reservation period. This is a proposed accounting invariant to prevent usage moving between periods. If actual provider cost exceeds an estimate, record the actual cost and block further cost-consuming operations as appropriate; a reservation cannot guarantee an external provider's final bill.

### 5.4 Batch rules

Discovery requests may be reduced to remaining allowance with clear notification. Email batches exceeding remaining allowance must be rejected with the permitted selection size. BC-04 maximum batch size remains 10. Follow-up batch capability remains governed by BC-05. No transfer of unused allowance between categories. Each queued item must be revalidated before dispatch.

### 5.5 Renewal reset

New period consumption starts at zero, excluding any reservations assigned to that new period. Never delete usage history to reset counters. Preserve prospects, qualified leads, decision-makers, drafts, email history and pending follow-ups subject to retention policy. ICP capacity does not reset. Permanent one-outreach-sequence-per-prospect restriction survives renewal and rediscovery. Existing historical prospects must not be counted as newly discovered merely because a new period begins.

## 6. SUB-04 — Subscription lifecycle

| Logical state | Meaning |
|---|---|
| Unclaimed | No trial claim or paid entitlement |
| Active | Current valid trial or paid period |
| Expired | End timestamp reached |
| Cancelled | Cancellation recorded; effective access depends on period type |

These are logical states, not a commitment to new database enums. Paid cancellation scheduled for period end must not prematurely revoke access.

### 6.1 Time and activation

Use server timestamps and half-open entitlement periods [start, end). Trial duration is 15 days from claim. Paid duration is one calendar month. Exact timezone and month-end policy (e.g. January 31) remain to be confirmed; do not silently replace calendar months with 30 days. Only one effective entitlement period per workspace. Expiry must be enforced synchronously even if stored status has not been updated by a worker.

Paid activation requires verified payment in future. Current release implements the internal activation contract and tests it using isolated fixtures, not a publicly accessible payment bypass. Duplicate verified payment events must not create duplicate periods. Early renewal and trial-to-paid overlap handling require explicit boundary rules before live checkout.

### 6.2 Cancellation and plan changes

Trial cancellation is immediate and irreversible for trial eligibility. Paid cancellation preserves entitlement until paid period end. No automatic renewal, mid-cycle paid upgrades/downgrades, proration or refunds in this release. Plan changes take effect at the next billing period. Preserve historical subscriptions and usage. Account deletion is separate.

If downgrade leaves more saved ICPs than the new capacity, preserve all records. Active ICP selection and enforcement policy remain unresolved; do not delete ICPs or arbitrarily choose active records. Block unsupported capacity-increasing operations pending a defined selection policy.

### 6.3 Expiry and follow-ups

Allow login, all pages, historical records, eligible reports, account/company settings and Plans & Billing. Block new discovery, DM searches, AI generation/qualification and all email sending. Preserve pending drafts, stages and deadlines. Continue permitted non-billable reply synchronization where possible, subject to mailbox authorization and retention. After renewal, revalidate reply status, suppression, mailbox and entitlement. Never automatically generate or send follow-ups. Any genuine reply stops the sequence independently of AI classification success.

## 7. SUB-05 — Integration

### 7.1 Existing database candidates

| Table | Responsibility |
|---|---|
| plans | Pricing, duration, limits |
| subscriptions | Periods and lifecycle history |
| usage_events | Reservations, settlement and historical consumption |
| startups / users | Workspace and Founder ownership |
| icps | Saved capacity |
| activities | Founder-visible lifecycle events |
| admin_audit_events | Administrative actions |

Verify actual columns, constraints, RPCs, RLS and usage views before migration. Required invariants: one durable trial claim, non-overlapping effective periods, unique operation keys, nonnegative units/costs, atomic reservations, tenant-scoped records and immutable historical settlement. No new tables are committed. Period attribution may require a compatible field or relation if existing accounting cannot represent it reliably.

### 7.2 Proposed API contracts

| Method | Path | Purpose |
|---|---|---|
| GET | /api/subscriptions/plans | Customer-visible plan catalog |
| GET | /api/subscriptions/current | Current entitlement and trial eligibility |
| GET | /api/subscriptions/usage | Current period usage and limits |
| GET | /api/subscriptions/history | Paginated historical periods |
| POST | /api/subscriptions/claim-trial | Atomic trial claim |
| POST | /api/subscriptions/cancel | Cancel current subscription |
| POST | /api/billing/checkout | Disabled future checkout |

Reuse existing equivalent routes. Current response should include logical status, plan code/name, period start/end, trial eligibility, cancellation effective time and permitted actions. Usage returns category limits, consumed and remaining units, with reservations reflected in availability. History must be tenant-scoped and paginated. No internal cost fields in Founder responses. Proposed stable errors: SUBSCRIPTION_REQUIRED, SUBSCRIPTION_EXPIRED, TRIAL_ALREADY_CLAIMED, ALLOWANCE_EXHAUSTED, SERVICE_LIMIT_REACHED, PAYMENT_DISABLED. Map to existing error conventions; disabled checkout may use 503 or existing feature-disabled convention. Never leak cost cap amounts in errors.

### 7.3 Frontend and Admin

Preserve current pages and styling. Dashboard trial popup after onboarding; Plans & Billing claim, plan selection, actual usage and expiry; contextual disabled actions and empty states throughout. Use targeted reads, not global workspace retrieval. Refresh entitlement after claim/cancel and on relevant mutations. Server remains authoritative for stale tabs. Admin sees plan status, period usage, actual provider costs and unknown-cost indicators; no private Founder email content or provider credentials. Reports use actual eligible period boundaries and existing BC-06 rules.

### 7.4 Security and migration

Use existing authenticated Founder session and tenant authorization, CSRF protections for cookie-authenticated mutations, separate Admin authorization and service-role database access only from backend. Validate inputs, rate-limit mutations, avoid logging credentials or sensitive payloads. Audit activation/cancellation without exposing private content. Inspect canonical schema and upgrade migrations; if changes are needed, provide transactional upgrade and matching fresh schema, preserve existing records/RLS and test fresh plus populated databases. Do not execute hosted migrations, commit or push without explicit approval.

## 8. Implementation sequence

SUB-01: audit existing routes/schema/UI, correct registration/onboarding entitlement dependency, implement claim and empty states. SUB-02: establish disabled billing contract. SUB-03: consolidate entitlement and atomic accounting across Hunter, AI, Gmail and follow-ups. SUB-04: implement lifecycle and expiry checks, renewal-period fixtures and cancellation. SUB-05: integrate targeted UI reads, Admin visibility, migrations and regression evidence. Resolve boundary decisions before implementing affected paths.

## 9. Acceptance tests

All tests below are planned, not executed.

| ID | Expected result |
|---|---|
| T01 | Registration creates no active trial |
| T02 | Onboarding completes without subscription |
| T03 | Trial offer appears after onboarding |
| T04 | Plans & Billing supports explicit claim |
| T05 | Concurrent claims create one trial |
| T06 | Trial expires exactly after 15 days |
| T07 | All pages remain accessible |
| T08 | Empty states contain no mock data |
| T09 | Unclaimed provider operations blocked |
| T10 | Plan limits originate from database |
| T11 | Every provider dispatch checks entitlement |
| T12 | Concurrent reservations cannot exceed limits |
| T13 | Duplicate operations do not double charge |
| T14 | Failures release unused units and retain incurred cost |
| T15 | Unknown costs remain unknown |
| T16 | Internal cost data is Admin-only |
| T17 | New period resets consumption without deleting history |
| T18 | ICP capacity does not reset |
| T19 | Expiry blocks dispatch even with stale stored status |
| T20 | Historical records remain accessible after expiry |
| T21 | Trial cancellation is immediate |
| T22 | Paid cancellation retains access until period end |
| T23 | Cancelled trial cannot be reclaimed |
| T24 | Renewal preserves prospect and outreach history |
| T25 | Pending follow-ups revalidate without automatic sending |
| T26 | Effective entitlement periods do not overlap |
| T27 | PayU checkout remains disabled |
| T28 | Plan selection cannot activate paid subscription |
| T29 | Direct API calls cannot bypass entitlement |
| T30 | Two-Founder tenant isolation passes |
| T31 | Existing frontend design preserved |
| T32 | Fresh and populated migrations preserve integrity |
| T33 | Founder and Admin regression suites pass |
| T34 | Uncertain provider dispatch reconciles without duplicate submission |
| T35 | Late settlement stays attributed to original reservation period |
| T36 | Category and aggregate email limits both enforced |

## 10. Open decisions and limitations

- Exact calendar-month timezone, month-end and early renewal boundaries; trial-to-paid transition overlap policy.
- Active ICP selection following downgrade and pretrial capacity interaction.
- Exact current source compatibility, subscription schema, RPC names and accounting period attribution; no repository audit performed for this document.
- Provider pricing/estimated-cost and unknown-cost enforcement policy.
- PayU API details, merchant configuration, payment persistence, tax/invoice handling, refunds and automatic renewals deferred.
- Historical data access remains subject to applicable retention and report eligibility rules.
- Proposed service/API names and error codes are design suggestions, not verified current implementation.

The following local AI accounting contract supersedes the original proposal within its tested scope. Payment integration remains deferred.

## Schema 38 AI accounting

The [business application](BC-03-ai-intelligence.md#16-schema-38-business-applications) references the original `usage_events.id`. Execution settlement, measured tokens and cost stay with its original subscription, including late receipts. Replaying an applied effect requires authorized access and creates no usage. Expiry prevents new effects and preserves confirmed results. Suspension blocks recovery.

Automatic recovery requires the original eligible period. Explicit recovery after renewal names the exact active subscription UUID and revalidates ownership, entitlement and business eligibility. A new permitted qualification unit belongs to the current eligible period. The `qualified:<prospect>` key deduplicates usage and an earlier-period charge retains the `REQUALIFICATION_POLICY_UNRESOLVED` hold. Draft generation reserves no email delivery. Existing explicit send accounting, plan prices and limits remain unchanged.

## Schema 39 commercial accounting

The [migration](../../../backend/supabase/upgrade_38_to_39.sql) adds immutable operator rate cards without changing any subscription value. Prices, category allowances and internal caps are provisional until the testing team provides consumption evidence. No AI token allowance is introduced. Verified local Ollama retains its zero direct-cost policy.

The priced claim checks the model, version, input and output bounds and validity. Dispatch rechecks validity and entitlement. Under the workspace lock, reserve the maximum of cached and uncached input rates across the full context plus the completion bound, converted to INR per million tokens and rounded up to paise. BC07 counts all categories against the same subscription cap. A paid execution stores its pricing and FX snapshot on the original ledger row.

Settlement prices uncached input, cached input and output once using exact numeric arithmetic. Keep measured overruns and failed usage. A confirmed result and receipt commit atomically. Pending and uncertain entries hold at least the reservation. Unknown terminal costs block new reservations in that period. The exact INR string remains private. The test policies are ceiling to paise or exact paise with a hold for nonrepresentable amounts. Neither is a production default. Approve rates, FX source and validity, rounding, reconciliation and provider bounds separately. Founder responses expose plan prices and unit allowances only.

The Founder API exposes public plan and unit projections. Unexpected upstream client errors receive generic messages and status-based codes. Explicit application errors and validation feedback retain their public contracts. The [activation boundary](BC-03-ai-intelligence.md#activation-boundary) requires proof that the reserved context covers the complete provider request before paid use.
