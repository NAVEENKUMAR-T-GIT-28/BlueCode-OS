# REG-03 | Founder password recovery implementation handoff

Planning only · 13 December 2026 · main at fff3df8 · schema 32 → 33 proposed

## 1. Evidence and boundaries

At C:\Users\navee\Downloads\Bluecode-OS the initial working tree was clean. History matches fff3df8 (SMTP), 643f1a1 (roadmap), 3e55758 (database docs), cc1db25 (email). Hosted 32, working Gmail, 140 passed/0 failed/1 skipped before REG-03A and four adapter passes are owner evidence. Neither hosted state nor live SMTP was tested here.

Follow docs/BLUECODE_IMPLEMENTATION_PLAN.md §4, docs/architecture/HLD.md BC-01 and security/database sections, and docs/architecture/lld/BC-01-identity-onboarding.md §§5, 11–13 and authentication acceptance. The HLD's older registration trial description conflicts with the current registration SQL and route. Preserve separate trial claiming. No entitlement check, usage event, Gmail access, outreach, tracking, AI, Admin, PayU or registration email verification in recovery.

| Inspected source | Finding and REG-03 gap |
|---|---|
| backend/src/modules/auth/routes/index.js | Only register, login, me, refresh, logout. Auth POSTs require X-CSRF-Token and responses use no-store. Login reads users, bcrypt-compares in Node, writes last_login_at, audits, checks workspace then independently inserts a session. Registration hashes at cost 12, calls register_startup_user then uses the same startSession. Both can insert after reset revoked all prior rows. No other active Founder session creator found. |
| backend/src/core/middleware/auth.js | HS256 access JWT 15 minutes, session/user/workspace checked per protected request. Seven-day absolute refresh session, 32 random bytes, SHA-256 digest, HttpOnly SameSite=Lax /api cookies, Secure in production. Refresh reads, validates then conditionally rotates the old digest on the same unrevoked, unexpired row. It does not create sessions. Logout revokes by digest. Preserve issuer, audience and cookie contract. |
| backend/src/app.js and bootstrap/modules.js | Credentialed CORS and origin guard, optional one-hop proxy trust, process-local API/auth limits default 300/20 per 15 minutes. These cannot enforce cross-instance account limits. |
| backend/supabase/01_schema.sql lines 30–40, 379–457, 1652–1664, 1719–1724 | users has unique lower(email), one user per startup, owner/member roles. founder_sessions and auth_challenges use composite ownership FKs, RLS, service CRUD and no public client access. Challenges already store UUID, otp_digest, unique nullable reset_digest, attempts 0–5, created_at, expires_at, verified_at, reset_expires_at, consumed_at. No purpose, delivery state, one-open constraint, expiry index or challenge RPC. No active writer found. |
| backend/supabase/upgrade_31_to_32.sql | Transactional version guard, Founder reports and stop trigger, ends at 32. Leave it and earlier migrations intact. |
| backend/src/infrastructure/providers/smtp/client.js and backend/tests/transactional-smtp.test.js | REG-03A provides readSmtpConfig and createTransactionalMailer with injected transport. Tests cover absent config, production TLS/auth, leading zero and recipient rejection/sanitization. Missing orchestration and live acceptance. |
| frontend/src/App.jsx, pages/Login.jsx and api.js under frontend/src | /login uses Login. Forgot link disabled, placeholder asks for new password too early and submit always errors. post includes credentials and CSRF. A 401 on an unlisted path triggers refresh and replay. |
| backend/tests | registration-contract.test.js tests manifest agreement. app-import.test.js covers auth gates. gmail-lifecycle.test.js uses synthetic cookie sessions. openapi.test.js asserts exact path inventory. validate_registration.py includes legacy Admin setup. None prove recovery concurrency. |

## 2. Proposed schema 33 and trust boundary

Reuse auth_challenges. Preserve existing rows by adding nullable purpose (NULL means legacy, never eligible), delivery_state (pending, accepted, failed), invalidated_at timestamptz. Require explicit purpose='password_reset' on new recovery writes. Use a CHECK with explicit non-null checks for that purpose. Require lowercase 64-hex otp_digest, created_at + 300 seconds = expires_at, attempts 0–5, verified_at/reset_digest/reset_expires_at either all absent or all present with accepted delivery, attempts <5, verified_at in [created_at,expires_at), reset digest 64 hex and reset expiry exactly verification +300 seconds. Consumption requires verification and no invalidation. Failed delivery or five misses requires invalidation. Terminal invalidation may retain earlier verification evidence. Do not repurpose consumed_at for failure. Keep existing reset_digest uniqueness. Add unique (startup_id,user_id,purpose) WHERE purpose='password_reset' AND consumed_at IS NULL AND invalidated_at IS NULL. Explicitly close expired rows on replacement. Index expiry for cleanup and retain auth_challenges_user and founder_sessions_user. No time-dependent partial predicate.

One small shared throttle table is justified if no shared atomic limiter exists at implementation time. Challenges require real user FKs and cannot count unknown emails or IPs. Do not create dummy accounts. Proposed public.recovery_limits(action text, scope text, key_digest text, window_start timestamptz, hits integer), PK (action,scope,key_digest), action request/verify/reset, scope ip/account, keyed 64-hex digest, positive hits and window_start index. RLS, no client policies, service CRUD only. Reuse an existing equivalent shared store instead if available. Bound growth by IP first, expire stale windows in bounded batches. No raw IP or email in counters. Keep retention of challenge history subject to owner policy.

### Exact proposed public RPCs

PostgREST named arguments below. All functions SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp, schema-qualify relations. In one transaction revoke EXECUTE on each exact overload from PUBLIC, anon, authenticated and grant only service_role among API roles. Check underlying service privileges. Never grant arbitrary clients a callable verifier. Reject NULL/malformed inputs explicitly. No dynamic SQL. RPC results stay server-side.

```sql
recovery_limit(p_action text,p_ip_key text,p_account_key text) returns text
request_password_reset(p_email text,p_id uuid,p_otp_digest text) returns text
finish_reset_delivery(p_email text,p_id uuid,p_accepted boolean) returns boolean
verify_reset_otp(p_email text,p_id uuid,p_expected_digest text,p_match boolean,p_reset_digest text) returns text
complete_password_reset(p_email text,p_id uuid,p_reset_digest text,p_password_hash text) returns boolean
issue_founder_session(p_user_id uuid,p_startup_id uuid,p_expected_hash text,p_refresh_digest text,p_login boolean) returns table(id uuid,expires_at timestamptz)
rotate_founder_session(p_previous_digest text,p_next_digest text) returns table(id uuid,user_id uuid,startup_id uuid,expires_at timestamptz)
```

- Limit in a separate committed call before work, including failures. Atomic UPSERT row windows in IP then account order. Stop at IP denial. Derive account key by HMAC of normalized login email even for unknown users, IP key from trusted normalized req.ip with distinct domain label. Proposed starting limits per 15 minutes (account/IP) request 5/15, verify 10/20, reset 5/10. Return ok/ip_limited/account_limited. Preserve stricter outer middleware. No account-dependent headers. Confirm thresholds, proxy chain and IPv6 grouping before release. Fail closed on limiter outage.
- For identity operations resolve hints without locks, then lock workspace → exact users row → challenge → sessions by ascending UUID where multiple. Use FOR SHARE on workspace for session issuance/rotation, FOR UPDATE on user for all transitions. Recheck identity, normalized users.email, ownership and role after locks. Derive IDs internally. Never trust request tenant IDs. Do not lock a session first to discover user. Take clock_timestamp() after waits. One RPC per transition, no bcrypt, SMTP or remote I/O inside transactions. Expected rejections return normally so counters commit.
- Request generates randomUUID and randomInt(0,1000000) padded to six ASCII digits in Node. HMAC-SHA256 with dedicated secret over an unambiguous versioned tuple [purpose,id,normalizedEmail,otp]. Resolve registered owner by lower(users.email), never contact address. Under user lock check newest recovery created_at including failed, consumed and verified rows. Before 60 seconds return ignored without disturbing current state. Otherwise invalidate every open recovery row including verified authorizations and insert pending in the same transaction. Return created or ignored (including absent account). One winner sends. A late SMTP callback can only finish its exact still-open pending row before OTP expiry. Failure invalidates that row. Timeout/crash leaves pending unusable until superseded. Never revive prior codes.
- Verify by email. Service reads only current challenge id and otp_digest scoped to resolved user/workspace and purpose. Compute candidate using that ID and timingSafeEqual on fixed 32-byte buffers, dummy work on misses. Pass the observed digest and internal match result to verify_reset_otp. Never accept either from HTTP. Under locks recheck exact ID, digest snapshot, purpose, owner, accepted delivery, open, unverified, attempts <5 and now < expires_at. Stale snapshots return invalid without charging the replacement. False increments once and invalidates at five, returning invalid without throwing. True sets verified_at and reset expiry once and stores only SHA-256 of a fresh 32-byte random token. Return verified only for the winning update. A second successful comparison cannot rotate authorization.
- Reset uses email, challenge UUID and random secret from the recovery cookie. Validate password then bcrypt-hash at cost 12 outside locks after rate limiting. Under locks recheck exact active verified challenge, account, digest and now < reset_expires_at, independent of original OTP expiry. Conditionally consume once, replace users.password_hash, invalidate sibling recovery state and revoke every unrevoked Founder session for that user and workspace, including rotated ones. Require expected row counts, roll back all on errors. Zero sessions is valid. Never expose hashes in diagnostics.
- Replace startSession insert with issue_founder_session. Login passes the exact bcrypt hash it compared, registration passes the exact locally generated hash sent to register_startup_user. Check current hash equality under user lock, active workspace and existing role policy. Never reread a newer hash as proof. Insert only on match, seven-day absolute expiry. Move last_login_at into successful login transaction and audit after commit. Return no row on mismatch. Registration identity may already exist, so direct to sign-in without recreating it. Drain old application instances before enabling reset or their direct inserts bypass this fence.
- Rotate resolves by old digest then locks in the same order. Recheck active workspace, composite identity, exact old digest, not revoked and unexpired. Update digest once without extending expiry or clearing revocation. Return no row on miss. Keep existing cookie helpers and activeUser checks. If issue/rotation wins first, reset revokes it. If reset wins first, old proof fails. Late Set-Cookie can contain only unusable credentials. Already authorized in-flight work cannot be recalled.

## 3. HTTP, SMTP and UI

Use strict Zod bodies, application error envelope {success:false,error,code,requestId}, no-store, existing origin policy and X-CSRF-Token: bluecode-browser on all three public POSTs. No Founder session required. Normalize email exactly as registration (trim, lowercase, email, max 254). Never send email, OTP or authorization in URLs.

| POST under /api/auth | JSON body | Response |
|---|---|---|
| /forgot-password | {email} | 202 {success:true,message:"If eligible, a code may arrive shortly."} for known, unknown, cooldown, account throttle and recipient-specific delivery failure. Same endpoint for resend. |
| /verify-otp | {email,otp} with six ASCII digits as string | 200 {success:true} plus recovery cookie only. All absent, wrong, locked, used, superseded and expired challenges return 400 RECOVERY_INVALID with identical wording. |
| /reset-password | {email,newPassword,confirmPassword} plus recovery cookie | 200 {success:true} on commit. Clear recovery and Founder cookies, no login. Invalid, missing, expired or replayed proof returns 400 RECOVERY_INVALID. |

Use 400 INVALID_INPUT for malformed fields without echo, 403 for origin/CSRF denial, 429 RATE_LIMITED for IP limits, 503 RECOVERY_UNAVAILABLE for system-wide configuration or dependency outages independent of account. Account throttle on verify/reset uses generic invalid. No remaining-attempt hints. Share register password schema (min 8 JS string units, max 72 UTF-8 bytes, no trimming), require exact confirmation. Cookie bc_recovery contains UUID and 64-hex secret separated by a dot. HttpOnly, Secure in production, SameSite=Lax for existing same-site topology, host-only, Path=/api/auth/reset-password, Max-Age=300. Reject duplicates. Clear with identical scope on success. Never store token in JSON or JS. Server invalidation governs resend. Do not let an unsuccessful verify wipe a concurrent winner's cookie.

Use a singleton createTransactionalMailer().sendPasswordResetOtp({email,otp}) only on created, using the matched normalized login address. Validate SMTP configuration globally before lookup. Avoid SMTP timing leakage by completing the short DB reservation before generic response, scheduling bounded in-process delivery independently of response completion and catching all failures. Apply a common measured response floor to all request outcomes and test distributions. No durable plaintext queue. If process dies or delivery outcome is ambiguous, require a fresh request after cooldown. No automatic SMTP retry. Redact request bodies, cookies, Set-Cookie, RPC arguments, SQL logs, provider errors and traces. Audit only coarse outcomes and opaque correlation IDs. Never log secrets or hashes. SMTP acceptance cannot establish inbox delivery.

Backend example only: SMTP_HOST, SMTP_PORT (587), SMTP_SECURE (false for STARTTLS), SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL, SMTP_FROM_NAME. Existing adapter requires authenticated production TLS and verifies certificates. Add proposed PASSWORD_RESET_OTP_SECRET (independent random ≥32 bytes, validate encoding, shared across instances, distinct from JWT and SMTP secrets). Use separate HMAC domain labels for limiter keys. Validate BC-01 defaults PASSWORD_RESET_OTP_LENGTH=6, PASSWORD_RESET_OTP_EXPIRY_SECONDS=300, PASSWORD_RESET_OTP_MAX_ATTEMPTS=5, PASSWORD_RESET_OTP_RESEND_SECONDS=60, PASSWORD_RESET_TOKEN_EXPIRY_SECONDS=300 against SQL constants. Reject configuration drift. Keep existing JWT settings and lifetimes. No VITE secrets. Missing recovery configuration must not disable unrelated login.

Enable Forgot password on the existing card, preserving branding, legal flow and sign-in. Replace placeholder with request → verify/resend → new password and confirmation → sign-in notice. Explicit submits only. Use text input, numeric keyboard, one-time-code autocomplete, preserve zeroes, disable duplicate actions, accessible alerts and server-authoritative cooldown. After resend clear entered OTP. Changing email restarts flow. Clear sensitive state on exit. No persistence, auto-login or dashboard redirect. Exclude all three paths from api.js automatic 401 refresh/replay and call clearSession after successful reset. Keep mock mode from contacting real SMTP.

## 4. Implementation order and exact file map

Paths below are repository relative. No changes to actual environment files.

1. Create backend/supabase/upgrade_32_to_33.sql. Append its equivalent transaction to backend/supabase/01_schema.sql. Update backend/src/core/readiness.js and backend/tests/core-readiness.test.js to require 33 and reject 32. Preserve exact catalog fixtures.
2. Create backend/tests/password-recovery-db.mjs. Modify backend/scripts/verify-qualification.ps1 and backend/tests/discovery-db.mjs as described below. Establish database concurrency tests first.
3. Modify backend/src/modules/auth/routes/index.js for session RPCs and recovery routes. Create backend/src/modules/auth/recovery.js for cryptography, validation, throttling and orchestration. Reuse backend/src/core/middleware/auth.js helpers and backend/src/infrastructure/providers/smtp/client.js unchanged. Document placeholders in backend/.env.example. No new package.
4. Update backend/docs/openapi.json (loaded by backend/src/docs-openapi.js), backend/tests/openapi.test.js exact inventory and backend/tests/app-import.test.js CSRF cases. Document public actions, cookie-only recovery security, errors and required header. Create backend/tests/password-recovery.test.js and backend/tests/founder-session.test.js using fixture DB, fake transport and cookie-aware HTTP tests.
5. Modify frontend/src/pages/Login.jsx and frontend/src/api.js. Keep /login in frontend/src/App.jsx. Verify browser flow with synthetic data.
6. Update docs/BLUECODE_IMPLEMENTATION_PLAN.md with actual results, docs/architecture/database/README.md and create docs/architecture/database/schema-33-full.eraser and schema-33-overview.eraser alongside historical diagrams.

## 5. Verification and acceptance

**Synthetic checks.** Verify six digits including 000000, HMAC separation, zero plaintext in persistence/logs, malformed inputs, 59/60s resend, OTP and token just before/at 300s, four misses then success, fifth lock, replay, delivery rejection/timeout and delayed callbacks. Compare unknown/known request body, status, headers and latency. Exercise throttling across two app instances and multiple challenges, hostile Origin, CSRF, duplicate cookies, UTF-8 72/73-byte passwords, confirmation mismatch and secret redaction. Cover active workspaces with no subscription, expired/cancelled and active plans. Verify unchanged Gmail credentials, allowances, Admin identity, other tenant sessions and plan rows. Assert no automatic login, old credentials and cookies denied, new password succeeds.

**Disposable PostgreSQL 18.** Extend the current wrapper's normalized canonical suffix comparison so 31→32 is still checked and 32→33 is final. Preserve historical schema 21 source 56ae790, repository, port, loopback, directory, SCRAM, synthetic role, catalog, repeat-refusal and finally cleanup guards. Populate users, sessions and a legacy challenge before applying 33 on upgrade_test. Compare their unchanged values immediately after upgrade. Fresh_test uses canonical plus 02_seed.sql. Update discovery-db.mjs line 17 version assertion to 33, invoke the new suite with {query,run,database} before --email-only exit while preserving email tests. Add repeat 33 rejection and wrong-version rejection. Verify service RPC execution and anon/authenticated denial. Never accept a remote connection string.

Use independent psql processes and explicit barriers, observe blocking before release, test both lock orders. Assert one accepted request and one mail attempt, exactly five committed misses under contention, one verification winner, resend fencing stale verify/delivery and already-issued authorization, exactly one reset and no replay. Pause login after bcrypt and registration after creation, reset then resume both separately. Test reverse order, two rotations of one token, refresh versus reset and late cookie delivery through /me. Inject a transaction error after password change to prove password, challenge and sessions roll back together. Test lock waits crossing expiry and tenant swaps. Do not infer concurrency from sequential assertions.

Proposed local commands from root after implementation in an isolated fixture shell. Stop on any nonzero exit. No live flags.

```powershell
pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -EmailOnly
Push-Location backend
$env:RUN_DB_INTEGRATION='false'
$env:DOTENV_CONFIG_PATH='NUL'
$env:SUPABASE_URL='https://fixture.invalid'
$env:SUPABASE_SERVICE_ROLE_KEY='fixture'
node --test tests/password-recovery.test.js tests/founder-session.test.js tests/transactional-smtp.test.js tests/registration-contract.test.js tests/core-readiness.test.js tests/openapi.test.js tests/app-import.test.js
node scripts/check.js
node scripts/validate-openapi.js
node --test tests/*.test.js
Pop-Location
Push-Location frontend
npm run build
Pop-Location
git diff --check
Get-FileHash backend/supabase/upgrade_32_to_33.sql -Algorithm SHA256
```

## 6. Owner-only hosted runbook and decisions

After independent review and explicit deployment authorization, verify target project, restorable backup, migration checksum, schema 32 and exact tables/constraints above. Compare catalog against readiness and save the ordered snapshot. Inspect existing challenge counts only. Stop on drift. Drain all API replicas and pause workers during version change. Execute only the reviewed upgrade_32_to_33.sql once in the authorized SQL editor. Require BEGIN, local safe search_path, bluecode_schema_version() IS DISTINCT FROM 32 rejection, all DDL and grants, version function replacement last, COMMIT. Never run canonical or seed on hosted data.

Run before and after as applicable. Expect version 32 then 33, unchanged plans, RLS true, seven exact signatures above, invoker mode, pinned search path, false/false/true execution and no PUBLIC grant. Inspect overloads and table grants as well.

```sql
select public.bluecode_schema_version();
select * from public.plans order by code;
select count(*) from public.auth_challenges;
select relname,relrowsecurity from pg_class where relnamespace='public'::regnamespace
 and relname in ('auth_challenges','founder_sessions','recovery_limits');
select oid::regprocedure,prosecdef,proconfig,proacl,
 has_function_privilege('anon',oid,'EXECUTE'),
 has_function_privilege('authenticated',oid,'EXECUTE'),
 has_function_privilege('service_role',oid,'EXECUTE')
from pg_proc where pronamespace='public'::regnamespace and proname in
 ('recovery_limit','request_password_reset','finish_reset_delivery','verify_reset_otp',
 'complete_password_reset','issue_founder_session','rotate_founder_session');
```

Confirm PostgREST cache, deploy matched backend and frontend, verify /api/ready, trusted origins/proxy and secure cookie topology. Only with separate live SMTP approval use a controlled Founder mailbox, two existing sessions, one delivery, resend, reset, revoked access/refresh and new login. Never capture the code. Verify no usage or Gmail change. Resume traffic only after checks. On failure keep traffic gated, roll back uncommitted DDL or use reviewed forward repair/owner-approved restore. Never reinstate a pre-reset session or password via blind rollback.

**Open decisions.** Confirm SMTP provider/sender, suspended workspace and member eligibility (proposal owner only, recovery never unlocks a workspace), limiter thresholds, retention and deployment topology. Reset notification remains optional pending approval. No Admin or PayU work.

**Separate release blocker.** Owner-reported npm audit high severity GHSA-mrhx-c7xc-m3w5 against Zod 3.25.76, suggested 4.6.7. Independently verify advisory, target and compatibility in a separate security migration covering both lockfiles and validation contracts. Track Node.js v25.9.0/nanoid engine warning separately and verify a supported runtime. No package changes or audit rerun during planning.
