# BlueCode OS — BC-01 Low-Level Design

**Subsystem:** Identity, Authentication and Founder Onboarding  
**Version:** 1.0 — design baseline  
**Date:** 2026-12-12  
**Repository destination:** `docs/architecture/lld/BC-01-identity-onboarding.md`  
**Status:** Discussion complete; implementation and schema verification pending.

## 1. Purpose and scope

Provide a secure, resumable Founder journey from registration to an operational workspace, with explicit activation of a free 15-day trial. Preserve the existing Founder and Admin UI models. Backend and database state are authoritative; no global workspace fetch or autosave is required.

Architecture: React/Vite Founder frontend, separate Admin frontend, Express modular backend, Supabase PostgreSQL, Nodemailer with platform SMTP. Existing Gmail outreach remains independent.

Out of scope: payment gateway, SES, company portfolio persistence, Hunter discovery implementation, AI qualification, outreach automation and meeting scheduling. Calendly scope is strictly collecting and storing a URL; no API authentication, availability checks, booking, webhooks or scheduling automation.

## 2. Subsystem index

| ID | Responsibility |
|---|---|
| BC-01.01 | Registration and trial claim |
| BC-01.02 | Legal acceptance |
| BC-01.03 | Login and sessions |
| BC-01.04 | Founder and company profile |
| BC-01.05 | ICP Builder |
| BC-01.06 | ICP review and approval |
| BC-01.07 | Calendly URL storage |
| BC-01.08 | Onboarding orchestration |
| BC-01.09 | Security and account recovery |
| BC-01.10 | Database and integration validation |

## 3. BC-01.01 — Registration and trial claim

### Registration

Retain name, email, password and four legal agreements. Normalize authentication email, validate inputs server-side, enforce uniqueness and hash passwords with bcrypt. Reject passwords exceeding bcrypt's supported byte length rather than silently truncating them. Do not confuse login email with profile contact email.

One transaction creates the Founder, workspace, required mailbox initialization records and four legal acceptance records. **Do not create an active trial at registration.** Preserve existing registration atomicity and legal history. Issue authentication cookies only after commit. Return a minimal identity and onboarding state. Duplicate email returns a safe conflict response; failure leaves no partial account.

### Trial claim

After initial onboarding, show the existing-style free trial offer on Dashboard. Claim activates a free 15-day subscription through the subscription service, with no payment, card, gateway or automatic paid conversion. Closing the offer persists dismissal; Plans & Billing continues to offer the trial while eligible.

Use a transaction that locks the workspace, checks historical trial eligibility and existing subscriptions, reads the trial plan, and creates the subscription once. Enforce uniqueness at database level or equivalent transactional invariant. Repeated/concurrent claims return the same result without resetting expiry or allowances. Start time is server claim time; expiry is start plus plan duration. Existing trial recipients are ineligible for a second trial. Expired trial cannot be reclaimed. Active paid subscriptions must not be replaced by a trial.

Proposed endpoints: `POST /api/subscriptions/claim-trial`, `POST /api/subscriptions/dismiss-trial-offer`. Physical representation of unclaimed state is pending schema audit; preferred design is no active subscription row, with eligibility derived from history. Preserve historical trial evidence.

| Trial plan field | Value |
|---|---:|
| Duration days | 15 |
| Price INR | 0 |
| Users | 1 |
| ICPs | 3 |
| Prospects | 400 |
| Qualified leads | 200 |
| Decision-maker searches | 200 |
| Initial emails | 200 |
| First follow-ups | 200 |
| Second follow-ups | 200 |
| Total emails | 600 |
| API cost cap INR | 2000 |

These are the discussed plan baseline, not hardcoded application constants. Verify actual plan records before deployment.

## 4. BC-01.02 — Legal acceptance

Retain existing UI, policy files and `legal_acceptances` table. Require exactly four current agreements before registration:

| ID | Version | Document |
|---|---|---|
| terms | 1.0 | Platform Terms, Acceptable Use & AI Usage Agreement |
| privacy | 2026-12-02 | Privacy Notice, Data Processing & Data Retention Agreement |
| email | 2026-12-02 | Email Outreach Authorisation & Customer Declaration |
| billing | 2026-12-02 | Subscription, Billing, Cancellation, Refund & Third-Party Service Policy |

Validate IDs, titles, versions, acceptance flags and supplied document hashes against the authoritative policy manifest. Reject missing, duplicate or stale agreements. Preserve existing user/workspace relationships, document ID/title/version/hash, client opened/read timestamps, server acceptance timestamp, IP and user agent. Client timestamps do not prove reading. Never fabricate acceptance or overwrite historical records. Keep historical agreement versions accessible to authorized Admin users. Future mandatory reacceptance policy is unresolved.

## 5. BC-01.03 — Authentication and session management

Retain email/password login UI. Normalize email, verify bcrypt hash, validate account and workspace status, establish session and return minimal state. Generic invalid-credential response; rate-limit attempts. Subscription absence or expiry must not prevent login.

| Setting | Design default |
|---|---|
| Access JWT | 15 minutes |
| Refresh session | 7 days |
| Storage | HttpOnly cookies only; never localStorage/sessionStorage |
| Cookie security | Secure in production; SameSite=Lax where topology permits |
| Refresh | Rotate refresh credential; store only digest |
| Logout | Revoke session and clear cookies |
| Password reset | Revoke all Founder sessions |

Use distinct Founder/Admin credentials, audiences and authorization middleware. JWT claims include user, workspace, session, issuer, audience and expiry. Validate signature, claims, active session and account status on protected requests. Refresh must reject revoked/expired sessions and prevent replay; coordinate concurrent refreshes in frontend. Use a bounded absolute session expiry. Frontend requests use `credentials: "include"`; no tokens in JSON responses. Clear legacy Founder token storage during transition. Enforce CSRF protection on state-changing requests, including authentication endpoints as applicable; use trusted origins and explicit credentialed CORS, never wildcard. Production cookie domains, paths and cross-site policy require deployment verification.

## 6. BC-01.04 — Founder and company profile

Retain existing Startup Setup and Settings UI. Active field mapping:

| UI field | Database | Validation |
|---|---|---|
| Full name | users.name | Required |
| Designation | users.designation | Required |
| Contact email | users.contact_email | Valid email, required |
| Mobile number | users.mobile_number | International format, required |
| Login email | users.email | Separate identity; not changed by profile save |
| Company name | startups.company_name | Required |
| Website | startups.website | Optional valid URL |
| Industry | startups.industry | Required |
| Custom industry | startups.custom_industry | Required when Other selected |
| Company size | startups.company_size | Required |
| Country | startups.country | Required |
| Business address | startups.business_address | Required |
| Product/service | startups.product | Required |
| Problem solved | startups.problem_solved | Required |

`GET /api/startup` retrieves profile; `PATCH /api/startup` validates an explicit allowlist and saves user and startup fields atomically. Set `setup_complete` only when all active requirements are satisfied. Preserve inputs on failure and prevent duplicate submissions. Settings edits use the same validation and ownership checks.

Dedicated Outreach Email remains frontend-only until SES; Company Profile & Portfolio is deferred. Neither section participates in validation, persistence, provider calls or onboarding gates. Preserve existing unrelated Gmail/document functionality and schema fields.

## 7. BC-01.05 — ICP Builder

Generate ICP means validate, normalize and persist structured criteria; no AI provider calls or charges during onboarding.

| Field | Database | Rule |
|---|---|---|
| Name | icps.name | Required, generated or editable |
| Industries | icps.industries | Required array; custom values supported |
| Geography | icps.geography | Required |
| Company size | icps.company_size | Required |
| Buyer roles | icps.roles | Required array; custom values supported |
| Company types | icps.target_company_types | Optional; B2B supported |
| Customer problem | icps.pain_points | Required |
| Objective | icps.objective | Fixed: Book qualified discovery conversations |
| Exclusions | icps.exclusions | Optional |

Trim and deduplicate arrays, reject empty values, validate lengths and allowed values. Proposed array limit 1–30 for required arrays. Preserve custom entries. Save draft before navigating to review. Lock workspace or use equivalent concurrency control to enforce ICP capacity and prevent duplicate initial drafts.

Allow one initial ICP before trial claim, independent of subscription existence. Additional ICP creation requires active entitlement and available capacity. Plan limits: Trial 3, Starter 1, Growth 3, Pro 10 (verify plan records). Support independently approved ICPs; each has stable identity. Editing an existing ICP is not a new capacity unit. On downgrade/expiry preserve records and restrict additional creation/discovery; detailed downgrade selection policy belongs to BC-07.

## 8. BC-01.06 — ICP review and approval

Review reads persisted company context and selected ICP from backend. Show actual criteria, product, problem solved, website and buyer roles. No fabricated supporting documents. Edit returns to builder; approval requires ICP identity and exact reviewed revision (e.g. updatedAt or version).

State transitions: draft → approved; editing approved criteria → draft/reapproval required. Review is a UI stage, not necessarily a separate stored state. Approve atomically with activity record. Reject stale revision with conflict and require reload. Repeated approval of the same unchanged revision is idempotent. Reject cross-tenant IDs. Discovery requires a selected currently approved ICP and active entitlement.

Existing single-approved-ICP constraints and latest-ICP assumptions must be audited and adapted for multiple ICPs. Preserve historical prospect qualification/outreach provenance: downstream records must reference the relevant ICP and reviewed criteria revision or immutable snapshot. Physical association/versioning design must be coordinated with BC-02/03; do not silently overwrite historical meaning.

## 9. BC-01.07 — Calendly URL storage

Collect the Founder's Calendly booking link using the existing Meeting Setup UI. Store in `startups.booking_url` via `PATCH /api/startup`; retrieve via `GET /api/startup`. Require completed company setup and approved initial ICP before initial save. Validate HTTPS URL syntax and reject embedded credentials. No external verification or provider calls. Permit later edits in Settings. Save successfully before Dashboard navigation. No new table. No meeting scheduling implementation in this LLD.

## 10. BC-01.08 — Onboarding orchestration

| Persisted state | Route |
|---|---|
| Registered, profile incomplete | /startup-setup |
| Profile complete, initial ICP absent | /icp-builder |
| Initial ICP draft | /icp-review |
| Initial ICP approved, booking URL absent | /booking-setup |
| Initial onboarding complete | /dashboard |

Use backend state for route gates and direct API authorization. Refresh, logout/login and browser reopening resume persisted progress. Failed saves do not advance state. Historical completion is distinct from current ICP approval; later edits must not restart onboarding. Proposed `startups.onboarding_completed_at` is set atomically on first valid completion; `trial_offer_dismissed_at` records dismissal. Backfill only when persisted evidence supports completion; do not invent historical dates.

`GET /api/auth/me` returns minimal identity, workspace, onboarding flags/nextRoute, subscription status, trial eligibility and showTrialOffer. No bulk prospects, contacts, outreach or follow-up data.

Example response (proposed contract):

```json
{"user":{"id":"uuid","name":"Founder","role":"owner"},"startup":{"id":"uuid","companyName":"Example"},"onboarding":{"profileComplete":true,"icpCreated":true,"icpApproved":true,"bookingComplete":true,"completed":true,"nextRoute":"/dashboard"},"subscription":{"status":"unclaimed","trialEligible":true,"showTrialOffer":true}}
```

| Capability | Unclaimed | Active trial/paid | Expired |
|---|---|---|---|
| Login, Dashboard, Settings, Plans & Billing | Yes | Yes | Yes |
| Initial ICP/profile editing | Yes | Yes | Yes |
| Historical records read access | Yes | Yes | Yes |
| Additional ICP creation | No | Within limit | No |
| Hunter, AI scoring, AI generation | No | Within limits | No |
| New outreach and automated follow-ups | No | Within limits | No |

Enforce entitlements on server and workers, not only UI. Preserve records after expiry. Existing reply capture may continue where supported; no new outreach dispatch without entitlement. BC-07 owns full paid lifecycle.

## 11. BC-01.09 — Password recovery and security

Forgot Password flow: enter registered email → request OTP → Nodemailer sends OTP via platform SMTP → verify OTP → receive short-lived recovery authorization → enter and confirm new password → atomically update hash, consume authorization and revoke all sessions → return to login.

Generate six-digit OTP using cryptographic randomness. Store keyed digest (server secret), never plaintext; compare safely. Five-minute expiry, five attempts, 60-second resend cooldown, invalidate old OTP on resend. Apply per-account and per-IP request/verification limits across challenges. Generic request response prevents account enumeration; avoid observable timing differences. Verification consumes OTP and issues a single-use recovery authorization with five-minute expiry. Store only token digest. Atomically enforce attempt limits and reset consumption. Do not auto-login. Do not log passwords, OTPs, tokens or SMTP secrets. Handle SMTP failure without falsely claiming delivery. Password reset notification is a proposed transactional email; delivery failure must not undo a completed reset.

Platform SMTP is independent of Gmail outreach, trial status and quota accounting. Use TLS and backend-only configuration:

```dotenv
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM_EMAIL=
SMTP_FROM_NAME=BlueCode OS
PASSWORD_RESET_OTP_EXPIRY_SECONDS=300
PASSWORD_RESET_OTP_LENGTH=6
PASSWORD_RESET_OTP_MAX_ATTEMPTS=5
PASSWORD_RESET_OTP_RESEND_SECONDS=60
PASSWORD_RESET_TOKEN_EXPIRY_SECONDS=300
```

Add a dedicated server-side OTP digest secret and validated session lifetime configuration. Port 587 uses STARTTLS; require TLS in production. Email verification at registration is not an agreed requirement.

## 12. API contract summary

Paths are proposed or retained from discussion; reconcile exact existing request/response shapes before coding.

| Method/path | Input | Result |
|---|---|---|
| POST /api/auth/register | name, email, password, legal consents | 201, identity/state + cookies |
| POST /api/auth/login | email, password | 200, identity/state + cookies |
| GET /api/auth/me | authenticated cookie | 200, minimal bootstrap |
| POST /api/auth/refresh | refresh cookie | 200, rotated cookies |
| POST /api/auth/logout | session cookie | 200/204, revoke and clear |
| POST /api/auth/forgot-password | email | 202, generic response |
| POST /api/auth/verify-otp | email/challenge, OTP | 200, limited recovery authorization |
| POST /api/auth/reset-password | recovery authorization, new password | 200/204, reset completed |
| GET /api/startup | session | 200, profile |
| PATCH /api/startup | allowed profile/booking fields | 200, persisted profile |
| GET /api/icp | selected ICP identity where applicable | 200, persisted ICP |
| PUT /api/icp | criteria, identity/revision where applicable | 200/201, draft |
| POST /api/icp/approve | icpId, reviewed revision | 200, approved ICP |
| POST /api/subscriptions/claim-trial | session | 200/201, subscription |
| POST /api/subscriptions/dismiss-trial-offer | session | 200/204, dismissal |

Multiple-ICP list/create/select contracts must be reconciled with existing UI and API. Do not expose raw credentials or accept client-supplied tenant identity as authority. Use consistent safe error envelope; 400 invalid input, 401 invalid authentication, 403 denied entitlement/authorization, 404 inaccessible resource, 409 conflict/stale revision, 429 rate limit, 503 transient dependency failure. Avoid leaking database internals.

## 13. BC-01.10 — Database design and integration

### Existing tables

Reuse `users`, `startups`, `legal_acceptances`, `plans`, `subscriptions`, `icps`, `mailbox_connections`, `audit_events`, `activities`. Existing registration/profile/ICP transaction functions should be adapted rather than duplicated where compatible. Proposed additions to startups: nullable TIMESTAMPTZ `onboarding_completed_at`, `trial_offer_dismissed_at`.

### Proposed founder_sessions

| Column | Type / constraint |
|---|---|
| id | UUID PK |
| user_id | UUID NOT NULL FK |
| startup_id | UUID NOT NULL FK |
| refresh_token_hash | TEXT NOT NULL, unique |
| created_at | TIMESTAMPTZ NOT NULL |
| last_seen_at | TIMESTAMPTZ NOT NULL |
| expires_at | TIMESTAMPTZ NOT NULL |
| revoked_at | TIMESTAMPTZ nullable |
| ip_address | INET nullable |
| user_agent | TEXT nullable |

Enforce composite user/workspace ownership. Index user/session expiry and active session lookups. Refresh rotation/replay detection may require additional token-family metadata; finalize physical design after audit.

### Proposed auth_challenges

| Column | Type / constraint |
|---|---|
| id | UUID PK |
| user_id | UUID NOT NULL FK |
| purpose | TEXT NOT NULL, constrained |
| otp_hash | TEXT NOT NULL |
| attempt_count | INTEGER NOT NULL, nonnegative |
| created_at | TIMESTAMPTZ NOT NULL |
| expires_at | TIMESTAMPTZ NOT NULL |
| verified_at | TIMESTAMPTZ nullable |
| consumed_at | TIMESTAMPTZ nullable |
| invalidated_at | TIMESTAMPTZ nullable |
| reset_token_hash | TEXT nullable |
| reset_token_expires_at | TIMESTAMPTZ nullable |

Index user/purpose and expiry; enforce one usable challenge per user/purpose with transactional invalidation. Constrain timestamp/state consistency. Define retention for expired challenges and revoked sessions; keep security audit events without secrets. RLS enabled, no public/anon/authenticated direct access to sensitive tables; backend service access and explicit tenant filters. Restrict function execution and set safe search paths.

### Logical relationships

```mermaid
erDiagram
 STARTUPS ||--|| USERS : current_founder
 STARTUPS ||--o{ ICPS : owns
 STARTUPS ||--o{ SUBSCRIPTIONS : history
 PLANS ||--o{ SUBSCRIPTIONS : defines
 USERS ||--o{ LEGAL_ACCEPTANCES : accepts
 USERS ||--o{ FOUNDER_SESSIONS : authenticates
 USERS ||--o{ AUTH_CHALLENGES : recovers
 STARTUPS ||--o{ FOUNDER_SESSIONS : scopes
 STARTUPS ||--o{ ACTIVITIES : records
```

### Admin integration

Retain separate Admin UI/authentication. Authorized Admin projections display registered Founder, company, registration date, legal history, onboarding completion, ICP count, trial unclaimed/active/expired, activation/expiry dates, last login and account status. Never expose password hashes, OTPs, refresh credentials or recovery tokens. No Founder access to Admin APIs. Use actual records, not mock data.

### Migration strategy

1. Audit exact current source, schema, functions, views, constraints and dependencies.
2. Resolve subscription absence in registration/auth/ICP paths; preserve historical trial eligibility.
3. Prepare transactional upgrade under `backend/sql-upgrades/` and equivalent canonical fresh schema in `backend/supabase/01_schema.sql`; update seed only where needed.
4. Test fresh and populated disposable databases, schema parity, RLS/grants, concurrency and rollback.
5. Preserve accounts, consent history, subscriptions, prospects, emails and unrelated AI changes. Do not rerun full schema/seed on hosted populated database.
6. Review evidence and obtain explicit approval before hosted migration. No destructive operations, commit or push without authorization.

## 14. Implementation packages

| Package | Deliverable | Dependency |
|---|---|---|
| REG-01 | Registration/legal acceptance; remove automatic trial | Schema preflight |
| REG-02 | HttpOnly JWT/session lifecycle | Session schema |
| REG-03 | Nodemailer OTP recovery | REG-02, SMTP |
| REG-04 | Atomic profile persistence | REG-01 |
| REG-05 | ICP drafts, multiple ICPs, revision approval | REG-04, pretrial allowance |
| REG-06 | Calendly URL and onboarding orchestration | REG-05 |
| REG-07 | Trial claim, dismissal, entitlements | REG-01/06 |
| REG-08 | Database parity and Admin integration | All preceding |
| REG-09 | End-to-end regression and evidence | All preceding |

Schema work required by a package must precede its runtime changes; REG-08 consolidates and verifies migrations rather than postponing prerequisites. Implement and test each package locally before advancing. Preserve existing UI and unrelated functionality.

## 15. Acceptance checklist

### Registration and legal
- [ ] Valid registration creates all required records atomically, without active trial.
- [ ] Duplicate email, invalid/stale/missing consent and forced database failure leave no partial account.
- [ ] Four agreements and historical acceptance records appear accurately in authorized Admin.

### Authentication and recovery
- [ ] Valid login works with no subscription, active trial and expired trial; suspended account denied.
- [ ] No JWT or refresh credential in browser storage or JSON; cookies have correct flags.
- [ ] Refresh, replay rejection, expiry, logout and password-reset revocation verified.
- [ ] CSRF, CORS, rate limits and Founder/Admin isolation verified.
- [ ] Real authorized SMTP OTP delivery verified; wrong, expired, reused and superseded OTP rejected.
- [ ] Recovery token is single-use; concurrent reset cannot succeed twice; no secrets in logs.

### Profile and ICP
- [ ] All active fields persist and reload; deferred sections do not block or persist.
- [ ] Profile transaction rolls back on failure.
- [ ] Initial ICP works before trial without AI usage; custom entries preserved.
- [ ] Multiple ICP capacity and concurrent initial creation enforced.
- [ ] Review uses persisted data; stale approval rejected; repeated approval idempotent.
- [ ] Editing requires reapproval without restarting completed onboarding.
- [ ] Historical downstream associations preserved or explicitly gated pending BC-02/03 integration.

### Booking and onboarding
- [ ] Calendly HTTPS URL stored and editable; no scheduling/provider calls.
- [ ] Invalid URL rejected; failed write does not advance onboarding.
- [ ] Refresh, logout/login, direct routes and browser reopen resume correct stage.
- [ ] Dashboard displays real persisted data; no bulk workspace fetch/autosave.

### Trial and integration
- [ ] Offer appears after onboarding; dismissal persists; Plans & Billing retains claim option.
- [ ] Claim starts 15-day trial from server time without payment; plan allowances authoritative.
- [ ] Concurrent claims create one trial; historical/expired trials cannot be reclaimed.
- [ ] Restricted provider operations and workers enforce entitlement; historical records retained.
- [ ] Fresh/populated migration tests, tenant isolation, Admin projections and existing Gmail regression pass.

## 16. Open decisions and limitations

This document consolidates the design discussion, not a fresh source-code audit or implementation report. Exact current schema, API signatures, UI compatibility and hosted readiness remain unverified. Proposed defaults include session/OTP lifetimes, two new tables, two startup columns, persisted trial dismissal and historical read access. Confirm physical unclaimed-trial representation, multi-ICP revision/provenance schema, downgrade handling, SMTP provider, production cookie topology, retention periods and future legal reacceptance policy before relevant implementation. No code, hosted database or repository changes are authorized by this document alone. Meeting scheduling is explicitly deferred, including any previously discussed BC-05 scheduling automation.
