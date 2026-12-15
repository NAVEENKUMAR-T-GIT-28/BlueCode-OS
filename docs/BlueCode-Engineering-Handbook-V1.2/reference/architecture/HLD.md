# BlueCode OS --- High-Level Design

## Approved email accounting policy — 13 December 2026

Each outgoing submission requires explicit Founder authorization and active entitlement. Reserve one total email unit. Initial, F1 and F2 also reserve their own category. A manual reply in an existing conversation consumes only the total. Receiving a reply consumes nothing. Settle once on Gmail acceptance. Retain uncertain reservations. A newly authorized follow-up uses the current period after renewal. Reconcile earlier reservations against their original period.

Only the server may apply a verified Gmail direct incremental cost of ₹0 for the configured project. Block live dispatch if pricing is unknown. Account separately for AI and infrastructure. The plan catalog is unchanged.

  ---------------------------------------------------------------------------------------------------
  Attribute                           Value
  ----------------------------------- ---------------------------------------------------------------
  Document ID                         BC-HLD-001

  Version                             1.0

  Date                                2026-12-12

  Status                              Proposed target architecture --- pending approval

  Repository location                 `docs/architecture/HLD.md`

  Baseline                            `BlueCode_APP02_Latest_20261212-105003.zip`

  Branch / commit                     `feature/ai-engine-mvp` / `a71085d`, plus uncommitted changes
  ---------------------------------------------------------------------------------------------------

## 1. Purpose and scope

BlueCode OS is a tenant-isolated B2B sales discovery and outreach platform. It enables a Founder to define an ideal customer, discover companies and decision makers, qualify prospects, send personalized email, automate follow-ups and convert interested recipients into meetings. Tracking, subscriptions and administration support the entire journey.

This document defines the target system boundaries, data ownership, integration contracts and implementation order. It is not an LLD, migration script, API specification or claim of production readiness. Each subsystem requires an approved LLD and verified implementation before its completion is recorded.

### 1.1 Scope boundaries

-   Founder registration uses email and password; legal acceptance, company setup, ICP builder/review and meeting-link setup are persisted.
-   Hunter is the discovery provider; AI is used when it adds value to search interpretation, qualification, generation or reply analysis.
-   Gmail is the current delivery provider. Preserve existing delivery and reply synchronization.
-   Dedicated Outreach Email / SES and Company Profile & Portfolio are deferred in onboarding. They must not block progress, persist new onboarding values or invoke providers. Existing unrelated functionality remains intact.
-   Store the public booking URL now; automated Calendly scheduling belongs to the conversion subsystem and is not yet implemented.
-   Payment provider selection, billing lifecycle, scoring methodology and production follow-up timing require separate decisions.

## 2. Architecture principles

1.  Retain the Express modular monolith, separate React/Vite Founder and Admin applications, and shared Supabase PostgreSQL database. Avoid introducing microservices without demonstrated need.
2.  PostgreSQL is authoritative for business state; frontend state is transient. Use page-specific projections and explicit writes, not global workspace snapshots or autosave for new flows.
3.  Authenticate and authorize every protected operation; derive tenant identity from authenticated context, never from a caller-supplied workspace ID alone.
4.  Use database transactions for related writes, constraints for integrity and durable operation identifiers for provider calls.
5.  Separate business state, provider receipts, usage accounting and security audit records. Derive analytics from persisted facts, not mock data.
6.  Treat external provider calls as fallible and nontransactional. Preserve uncertain outcomes and reconcile rather than blindly retrying.
7.  Preserve existing working functionality and data. Introduce schema changes only after an LLD establishes the need and migration safety.

## 3. System context and logical architecture

``` mermaid
flowchart TB
    F[Founder React application] --> FA[Founder API /api]
    A[Admin React application] --> AA[Admin API /api/admin]
    subgraph B[Express modular monolith]
        FA --> I[Identity and onboarding]
        FA --> D[Discovery]
        FA --> Q[AI intelligence]
        FA --> O[Outreach]
        FA --> W[Follow-up and conversion]
        AA --> M[Admin management]
        I --> S[Subscription and entitlements]
        D --> S
        Q --> S
        O --> S
        W --> S
        I --> T[Tracking and audit]
        D --> T
        Q --> T
        O --> T
        W --> T
        M --> T
        M --> S
    end
    B --> DB[(Supabase PostgreSQL)]
    D --> H[Hunter API]
    Q --> AI[Central AI engine / provider]
    O --> AI
    W --> AI
    O --> G[Gmail API]
    W --> G
    W -. future .-> C[Calendly]
    J[Background worker runtime] --> W
    J --> D
    J --> Q
```

The worker runtime is a logical execution boundary; it may initially run within the existing backend deployment. Provider credentials remain server-side. Admin accesses the same authoritative data through separate authorization and restricted projections, not through Founder tokens.

## 4. End-to-end business flow

``` mermaid
flowchart TD
    R[Register and accept agreements] --> P[Save company profile]
    P --> I[Build and approve ICP]
    I --> B[Save booking URL]
    B --> D[Discover companies and decision makers]
    D --> Q[Score fit, triggers, signals and intent]
    Q --> L[Leads page: Founder selects prospect]
    L --> E[Generate and review personalized email]
    E --> G[Send via Gmail]
    G --> W[Monitor reply and follow-up deadlines]
    W --> C{Outcome}
    C -->|Positive reply| M[Meeting scheduling workflow]
    C -->|Negative reply| X[Stop outreach]
    C -->|No reply after two follow-ups| X
    C -->|Unclear or automated reply| H[Hold for policy or review]
```

Tracking and entitlement checks apply throughout this flow, not only at its end. A positive reply is not a confirmed meeting; a booking must be supported by authoritative scheduling evidence.

## 5. Subsystem boundaries and target responsibilities

  -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  ID                Subsystem                  Inputs                                                       Outputs / consumers
  ----------------- -------------------------- ------------------------------------------------------------ -------------------------------------------------------------------------------
  BC-01             Identity and onboarding    Registration, agreements, profile, ICP, booking URL          Authenticated tenant and approved ICP; BC-02, BC-07, BC-08

  BC-02             Prospect discovery         Approved ICP, entitlement, Hunter results                    Tenant-owned companies and decision makers; Prospects, Decision Makers, BC-03

  BC-03             Prospect intelligence      ICP, prospect facts, verified evidence                       Scores, explanations, triggers, signals and intent; Leads, BC-04

  BC-04             Outreach                   Selected prospect/contact, ICP, intelligence, instructions   Draft, delivery receipt, thread and tracking state; BC-05, BC-06

  BC-05             Follow-up and conversion   Sent message, deadlines, replies                             Two follow-ups, reply classification, termination or meeting state

  BC-06             Tracking and analytics     Persisted events and receipts from all modules               Dashboard, Pipeline, Reports, Admin metrics

  BC-07             Subscription management    Plan, subscription, usage and operation reservations         Entitlements, quota decisions, billing state

  BC-08             Admin management           Authorized platform projections and commands                 Operational monitoring, management and privileged audit
  -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

### BC-01 --- Identity and onboarding

Registration atomically creates Founder, workspace, trial, two disconnected mailbox placeholders and four legal acceptances using the existing registration RPC. The required agreements are terms, privacy, email outreach and billing; historical acceptances remain intact. Login validates credentials and current access rights. Company and contact fields are persisted separately from login identity. ICP draft and approval must be tenant-scoped, concurrency-safe and revision-aware. The booking URL is validated and persisted. Onboarding resumes from the first incomplete persisted stage. `setup_complete` refers to company setup; overall completion is derived from profile, approved ICP and booking URL. Production session revocation, email verification and recovery require a security LLD; do not introduce new tables prematurely.

### BC-02 --- Prospect discovery

Use approved ICP criteria to construct bounded Hunter queries; AI interpretation is optional and must not silently alter user-approved targeting. Persist normalized companies and contacts with tenant relationships, provider provenance and applicable retention deadlines. Deduplicate within the tenant, preserve legitimate manual records, enforce quota reservations and handle partial provider failures. Prospects and Decision Makers pages read the same persisted entities. Respect provider retention and suppression rules; do not retain restricted provider data indefinitely.

### BC-03 --- Prospect intelligence

Separate deterministic ICP fit from evidence-backed AI enrichment. The final scoring formula, trigger taxonomy, buying signals, intent categories, evidence sources and freshness rules are pending research. The target output includes score, explanation, evidence provenance, evaluation time and methodology version. Missing evidence must not be fabricated or interpreted as verified intent. Unscored prospects remain distinguishable from low-scoring prospects. Leads is a projection of qualified prospects, not a duplicate company store. AI output must be schema-validated and accounted for through the centralized engine.

### BC-04 --- Outreach

Founder selects an eligible prospect and decision maker. AI generates an editable draft using approved ICP, company/product context, contact role, verified intelligence and outreach instructions. Draft generation and sending are distinct operations. Gmail delivery uses the connected authorized mailbox, durable send reservation, provider message/thread identifiers and persisted delivery result. Preserve existing delivery, reply and tracking infrastructure. Enforce suppression, authorization and quota checks before sending; never dispatch a mock draft as real mail. Do not blindly resend when provider acceptance is uncertain.

### BC-05 --- Follow-up and conversion

``` mermaid
stateDiagram-v2
    [*] --> InitialSent
    InitialSent --> Followup1Sent: deadline / no reply / eligible
    Followup1Sent --> Followup2Sent: deadline / no reply / eligible
    Followup2Sent --> ClosedNoReply: final deadline / no reply
    InitialSent --> ReplyHold: reply detected
    Followup1Sent --> ReplyHold: reply detected
    Followup2Sent --> ReplyHold: reply detected
    ReplyHold --> ClosedNegative: negative or opt-out
    ReplyHold --> MeetingPending: positive
    ReplyHold --> ReviewRequired: uncertain or automated reply
    MeetingPending --> MeetingBooked: verified booking
```

Three configurable waiting periods are required: initial to first follow-up, first to second, and second to termination. Development uses one-minute intervals via environment configuration; production intervals are not approved yet. Before every dispatch, recheck replies, suppression, entitlement and sequence ownership. A detected reply pauses further automated follow-ups while classification runs. Negative replies terminate outreach; positive replies initiate meeting scheduling. Uncertain, automated, bounced or unsubscribe outcomes require explicit policy; opt-outs must suppress further sending. Worker claims, retries and provider reconciliation must be durable and concurrency-safe. Existing first-follow-up workflow is not proof of a complete two-follow-up implementation. Automatic sending versus existing approval behavior must be reconciled in the LLD.

### BC-06 --- Tracking and analytics

Track discovery, qualification, contact identification, draft generation, sends, opens, clicks, replies, follow-up stages and confirmed meetings. Use stable event identifiers and tenant-scoped correlations. Distinguish provider observations from confirmed business outcomes; open and click tracking can be affected by proxies and scanners. Define metric denominators, reporting windows, deduplication and attribution in the LLD. Founder reports exclude internal provider costs; authorized Admin monitoring may expose aggregated cost and usage. Never synthesize historical usage or meeting records.

### BC-07 --- Subscription management

Retain the existing trial, starter, growth and pro catalog. Separate current inventory capacity, historical consumption and provider cost. Enforce allowances server-side before operations, with transactional reservations and settlement. Define expiry, renewal, plan changes, reset cadence, failed/uncertain operation handling and payment integration in the LLD. The trial is currently 15 days; the target is to use authoritative plan configuration. Payment gateway and billing lifecycle remain undecided. Expired users must not perform restricted business operations; permitted account and renewal access requires a product decision.

### BC-08 --- Admin management

Maintain a separate Admin application, credentials, JWT configuration and database-backed sessions. Use restricted projections for users, startups, workspaces, subscriptions, agreements, usage, provider health and audits. Avoid exposing private Founder contacts, email bodies, secrets or password hashes. Privileged mutations require authorization and reliable audit records. Admin must display authoritative data and explicit unavailable states, not mock metrics. Operational support and payment management depend on their underlying business systems.

## 6. Data architecture

### 6.1 Logical ownership

  ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  Domain                  Existing database entities to reuse                                                                                   Ownership / integrity
  ----------------------- --------------------------------------------------------------------------------------------------------------------- -----------------------------------------------------------------------------------
  Identity                `users`, `startups`, `legal_acceptances`                                                                              Workspace is tenant root; current single-Founder constraint retained

  Targeting               `icps`                                                                                                                Tenant-owned; current single-approved-ICP behavior; multi-ICP policy pending

  Discovery               `prospects`, `decision_makers`, `hunter_requests`, `hunter_allowances`, `hunter_suppressions`                         Tenant-scoped company/contact relationships and provider retention

  Intelligence            `prospect_signals`, `prospects`                                                                                       Prospect and tenant association; future evidence/revision storage assessed in LLD

  Delivery                `outreach`, `mailbox_connections`, `mail_messages`, `campaign_templates`, `campaign_deliveries`, `campaign_senders`   Tenant, prospect, contact and provider thread association

  Conversion              `follow_ups`, `followup_sequences`, `outreach_replies`                                                                Original outreach and sequence ownership; durable stage state

  Tracking                `email_events`, `mail_observations`, `activities`                                                                     Event provenance and deduplication

  Entitlements            `plans`, `subscriptions`, `usage_events`                                                                              Plan reference, tenant subscription and operation ledger

  Administration          `admin_users`, `admin_sessions`, `admin_audit_events`, `audit_events`                                                 Separate Admin identity; distinct security and business audit domains

  Documents               `documents`                                                                                                           Existing functionality retained; portfolio onboarding deferred
  ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

This is a logical inventory, not a complete physical schema or a proposal to add tables. AI-specific schema and accounting extensions are documented separately in `docs/ai/` and the AI migration.

``` mermaid
erDiagram
    STARTUPS ||--|| USERS : current_owner
    STARTUPS ||--o{ ICPS : owns
    STARTUPS ||--o{ SUBSCRIPTIONS : holds
    PLANS ||--o{ SUBSCRIPTIONS : defines
    USERS ||--o{ LEGAL_ACCEPTANCES : accepts
    STARTUPS ||--o{ PROSPECTS : owns
    PROSPECTS ||--o{ DECISION_MAKERS : has
    PROSPECTS ||--o{ PROSPECT_SIGNALS : has
    PROSPECTS ||--o{ OUTREACH : receives
    OUTREACH ||--o{ MAIL_MESSAGES : contains
    OUTREACH ||--o{ OUTREACH_REPLIES : receives
    OUTREACH ||--o{ FOLLOWUP_SEQUENCES : tracks
    STARTUPS ||--o{ USAGE_EVENTS : consumes
    ADMIN_USERS ||--o{ ADMIN_SESSIONS : authenticates
```

The diagram expresses conceptual ownership, not exact physical foreign keys or all cardinality constraints. ICP-to-discovery provenance and optional contact links must be explicitly reviewed in their LLDs.

### 6.2 Database evolution policy

-   Canonical fresh installation: `backend/supabase/01_schema.sql`, then `02_seed.sql` according to its README.
-   Existing deployments: reviewed transactional upgrades under `backend/sql-upgrades/`; never rerun fresh schema or seed over populated production data.
-   Each LLD must inventory existing columns, keys, indexes, RLS, grants, functions and consumers before proposing changes.
-   Prefer normalized authoritative fields, composite tenant integrity and bounded indexed reads. Preserve legacy fields until their dependencies are removed deliberately.
-   Keep canonical schema and upgrade equivalent; verify fresh and populated upgrades, grants, constraints, retention and rollback/recovery.
-   Readiness version must reflect actual installed objects. APP-02 proposes schema version 13; hosted migration sequence and AI prerequisite must be verified before deployment.
-   No destructive changes, synthetic history, hosted migration execution or Git publication without explicit approval.

## 7. Cross-cutting reliability and security

  -------------------------------------------------------------------------------------------------------------------------------------------------------
  Concern                             Target requirement
  ----------------------------------- -------------------------------------------------------------------------------------------------------------------
  Authentication                      Separate Founder/Admin token audiences and secrets; production Founder session hardening planned

  Tenant isolation                    Server-derived tenant scope, composite relationships, two-tenant negative tests; service-role access bypasses RLS

  Validation                          Allowlisted request fields, structured errors, consistent frontend/backend rules

  Provider reliability                Bounded timeouts, retry only safe operations, rate-limit handling, durable receipts and reconciliation

  Idempotency                         Unique operation keys scoped to tenant; duplicate requests must not repeat paid or visible side effects

  Workers                             Atomic claim, lease/recovery policy, bounded retries, terminal state and reply recheck

  AI                                  Central engine, validated outputs, versioned prompts, actual token accounting, no fabricated evidence

  Privacy                             Minimize provider payloads, redact logs, protect credentials, respect retention and suppression

  Observability                       Correlate request, operation, provider receipt and audit IDs; alert on stuck jobs and uncertain outcomes

  Performance                         Bounded pagination, indexed queries, minimal auth bootstrap, page-specific projections

  Availability                        Health/readiness checks, provider degradation handling, backup and recovery exercises
  -------------------------------------------------------------------------------------------------------------------------------------------------------

Numeric latency, throughput, availability, RPO and RTO targets require workload and deployment decisions. They are not invented in this HLD.

## 8. Deployment architecture

Separate Founder and Admin web origins communicate over HTTPS with the Express API. The backend and worker runtime use server-side credentials to access Supabase and providers. Restrict CORS to approved origins, validate environment configuration, protect OAuth callbacks and tracking endpoints, and keep secrets out of frontend bundles and archives. Use disposable local databases for migration tests and a staging environment before hosted rollout. Production AI remains disabled until provider, accounting and reliability gates pass. Public tracking callbacks need an externally reachable HTTPS deployment; localhost evidence does not establish external tracking reliability.

## 9. Baseline and implementation status

The baseline archive contains existing Founder/Admin apps, the modular backend, canonical schema, DB03 accounting, AI engine work and uncommitted APP-01/APP-02 changes. The archive handoff identifies branch `feature/ai-engine-mvp` at `a71085d`. Existing architecture documentation confirms page-specific Founder projections and separate Admin APIs. AI progress documentation reports local inference and accounting tests, with production AI disabled and receipt recovery/reset policy gaps.

  ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  System                  Baseline assessment                                                               Completion gate
  ----------------------- --------------------------------------------------------------------------------- ------------------------------------------------------------------------------
  BC-01                   Registration working previously; APP-02 local changes awaiting final validation   Complete onboarding and hosted compatibility verified

  BC-02                   Existing Hunter integration                                                       Live discovery and persistence, quotas, deduplication and retention verified

  BC-03                   Basic scoring and AI infrastructure                                               Approved intelligence methodology and evidence-backed results

  BC-04                   Gmail delivery previously tested; AI draft development support                    Contextual generation and delivery/reconciliation verified

  BC-05                   Existing worker and reply sync; target sequence incomplete                        Both follow-ups, reply stop, classification and meeting outcomes verified

  BC-06                   Existing event/reporting infrastructure                                           Authoritative cross-flow metrics and external tracking verified

  BC-07                   Plan and accounting foundation                                                    Approved lifecycle and consistent entitlement enforcement

  BC-08                   Separate Admin and projections                                                    Operational consistency and security across completed modules
  ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

Earlier percentage estimates are planning heuristics, not acceptance evidence. This document does not certify runtime behavior or hosted schema state.

## 10. LLD roadmap and implementation gates

Create each LLD under `docs/architecture/lld/` only when its requirements are discussed and approved. The following is a document plan, not completed LLDs.

  --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  Order                   Planned document                   Required subsystem coverage
  ----------------------- ---------------------------------- ---------------------------------------------------------------------------------------------------------------------------
  1                       `BC-01-identity-onboarding.md`     Registration, agreements, login/logout, profile, ICP draft/review/approval, booking URL, resume, recovery/security

  2                       `BC-02-prospect-discovery.md`      ICP query mapping, Hunter company discovery, contact discovery, persistence, deduplication, retention, quotas

  3                       `BC-03-prospect-intelligence.md`   Evidence acquisition, fit scoring, triggers, buying signals, intent, AI execution, score persistence and Leads projection

  4                       `BC-04-outreach.md`                Prospect selection, AI context, draft lifecycle, Gmail OAuth, sending, tracking, receipts and recovery

  5                       `BC-05-followup-conversion.md`     Scheduler, first/second follow-up, reply synchronization, classification, suppression, termination, Calendly

  6                       `BC-06-tracking-analytics.md`      Event taxonomy, attribution, metrics, reporting windows, Dashboard/Pipeline/Reports

  7                       `BC-07-subscriptions.md`           Plans, trial, entitlements, usage ledger, reset, renewal, upgrades/downgrades, billing

  8                       `BC-08-admin.md`                   Admin authentication, directories, mutations, audit, monitoring and reporting
  --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

BC-01 is first. Its implementation packages will proceed through registration/legal acceptance, login, company profile, ICP creation/approval, booking/onboarding orchestration, then integrated validation and production security hardening. BC-03 research may proceed in parallel, but implementation must not invent its scoring methodology. BC-06 and BC-07 contracts must be considered from the first subsystem even though their full LLDs follow later.

### 10.1 Mandatory LLD structure

Every LLD must contain: approved requirements and exclusions; current source and schema inventory; gap analysis; component responsibilities; sequence and state diagrams; field-level frontend/API/database mapping; request/response and error contracts; constraints, indexes, RLS and grants; transaction and concurrency rules; provider and failure handling; usage and tracking contracts; migration and recovery plan; tests and acceptance criteria; implementation packages; open decisions and evidence.

### 10.2 Definition of done

1.  Requirements and LLD approved; no unresolved blocking decisions.
2.  Targeted implementation preserves unrelated working behavior.
3.  Unit, API, database, concurrency, tenant-isolation and browser tests pass as applicable.
4.  Fresh and populated database migration paths verified if schema changes.
5.  Provider behavior verified in controlled tests and authorized live checks where needed; simulated results labeled.
6.  Frontend and Admin show persisted authoritative data; failure states are explicit.
7.  Documentation, API contracts, evidence and migration instructions updated.
8.  User approves hosted rollout separately; record actual deployment and post-deployment verification.

## 11. Open decisions and risks

  --------------------------------------------------------------------------------------------------------------------------------
  Decision / risk                                              Owner / resolution phase
  ------------------------------------------------------------ -------------------------------------------------------------------
  APP-02 final validation and hosted schema version            BC-01; verify migration chain before rollout

  Required profile fields and stale ICP approval               BC-01; align all layers

  Founder sessions, email verification, recovery               BC-01 security LLD; approve delivery mechanism and session policy

  Multi-ICP selection and approval semantics                   BC-01/BC-02; reconcile plan allowances

  Hunter mapping and provider retention                        BC-02; validate provider behavior and policy

  AI scoring, evidence and intent methodology                  BC-03; team research pending

  AI provider production enablement and receipt recovery       BC-03/BC-04; reliability and cost gates

  Production follow-up intervals and approval policy           BC-05; user confirmation

  Neutral/automated replies and meeting scheduling consent     BC-05; define safe hold and booking rules

  External tracking accuracy and privacy                       BC-06; validate public HTTPS and metric semantics

  Renewal, quota reset, payment and expiry access              BC-07; product decisions

  Operational SLOs, recovery targets and deployment topology   Before production; measure and approve
  --------------------------------------------------------------------------------------------------------------------------------

## 12. Repository references and change control

-   `docs/ARCHITECTURE.md` --- existing application boundaries.
-   `docs/API_CONTRACTS.md` --- existing API contracts; reconcile with each LLD.
-   `docs/database/DB_TARGET_ARCHITECTURE.md`, `DB_MIGRATION_PLAN.md`, `DB_DATA_DICTIONARY.md` --- database design and migration references.
-   `docs/ai/AI_ENGINE_ARCHITECTURE.md`, `AI_ENGINE_PROGRESS.md` --- AI architecture and evidence.
-   `docs/admin/ADMIN_ARCHITECTURE.md`, `ADMIN_SECURITY_MODEL.md` --- Admin boundaries.
-   `backend/supabase/01_schema.sql` and `backend/sql-upgrades/` --- physical schema and upgrade source of truth.

This HLD is the proposed master target architecture. Existing code and schema describe the current implementation, not necessarily the target. Resolve discrepancies explicitly in the relevant LLD and record approved decisions in `docs/DECISIONS.md`. Update this HLD when a system boundary or architectural decision changes; keep detailed implementation changes in the corresponding LLD.

No code, database, Git branch or hosted environment was changed in preparing this document. The source archive was inspected for baseline metadata, module inventory and architecture/AI progress documentation; this is not a new exhaustive source audit or runtime validation.
