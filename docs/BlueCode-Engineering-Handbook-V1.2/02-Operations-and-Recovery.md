# Operations and disaster recovery

## Preserve three independent assets
1. This documentation archive (no secrets).
2. Source and complete Git history: `BlueCode-RC1-Phase10-20261215-095849.bundle` (owner-verified SHA256 `9BB7720147B62BF9FAD180BB3790FD76A2FA2AC16C3FE28752A1DE64350FF2AA`). The bundle includes main and both Gmail/Phase10 tags. Keep an encrypted off-machine copy. A source ZIP alone cannot reproduce historical upgrade tests.
3. Separately encrypted database backups and secret inventory. Git bundle does not include untracked environment files, database records, OAuth tokens, provider accounts or stashes. Do not assume a historical dump is current. Preserve encryption keys needed to decrypt restored mailbox tokens, but do not include them here.

## Restore source on a new Windows machine
Use a new empty destination, never overwrite the working repository. Verify the bundle checksum before cloning. Commands are documented recovery instructions, not executed by this dossier.
```powershell
$ErrorActionPreference='Stop'
$bundle = Read-Host 'Full path to saved Phase 10 bundle'
$expected='9BB7720147B62BF9FAD180BB3790FD76A2FA2AC16C3FE28752A1DE64350FF2AA'
if ((Get-FileHash -LiteralPath $bundle -Algorithm SHA256).Hash -ne $expected) {throw 'Wrong bundle'}
$dest=Join-Path $HOME 'BlueCode-Recovered'
if(Test-Path $dest){throw 'Destination already exists'}
git clone -b main $bundle $dest
if($LASTEXITCODE){throw 'Clone failed'}
Set-Location $dest
git bundle verify $bundle
if($LASTEXITCODE){throw 'Bundle invalid'}
if((git rev-parse HEAD) -ne '8bb5bc3fc438e4c9b4ef6955270ada739537cc04'){throw 'Wrong HEAD'}
if((git rev-list -n 1 checkpoint/rc1-phase10-internal-verified) -ne (git rev-parse HEAD)){throw 'Wrong tag'}
git status -sb
if(git status --porcelain){throw 'Dirty tree'}
git cat-file -t '56ae790:backend/supabase/01_schema.sql'
if($LASTEXITCODE){throw 'Historical regression baseline missing'}
```

## Prerequisites
Windows PowerShell 7.4+ (`pwsh`), Git, Node.js 20+ compatible with lockfiles (launcher recommends 25.9.0 or compatible supported runtime), npm, Docker Desktop Linux containers. PostgreSQL 18 command-line binaries on PATH for the cumulative disposable regression; the local launcher uses PostgreSQL 17 Docker image, not the same instance. Chrome for browser fixture tests (BC_CHROME override). Optional local Ollama and Langfuse are not required for default isolated operation. Dependency downloads require network; provider requests do not.

## Install and launch isolated local mode
From recovered repository root, inspect `Start-BlueCode-Dev.ps1` and lockfiles. Use npm ci for backend and frontend; do not install or seed Admin unless assigned. Docker image pulls are dependency acquisition only. Stop existing managed services before restarting; never terminate unrelated port owners.
```powershell
$ErrorActionPreference='Stop'
foreach($app in 'backend','frontend'){
 Push-Location $app
 try { npm ci; if($LASTEXITCODE){throw "Dependency installation failed: $app"} }
 finally { Pop-Location }
}
docker --context desktop-linux pull postgres:17
if($LASTEXITCODE){throw 'Postgres image unavailable'}
docker --context desktop-linux pull postgrest/postgrest:v12.2.12
if($LASTEXITCODE){throw 'PostgREST image unavailable'}
pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -NoBrowser
if($LASTEXITCODE){throw 'Launcher failed'}
Invoke-RestMethod http://127.0.0.1:4000/api/ready
```
Default launcher initializes only a new managed database, checks schema 46 and seeded catalog, creates ephemeral local secrets, disables providers and workers, starts API 4000 and Founder 5173. Open http://127.0.0.1:5173/login and register a synthetic development account. Use legal consent and explicit trial activation flows. Local managed resources: `bluecode-founder-pg42`, `bluecode-founder-rest42`, `bluecode-founder-local42`, DB `founder`; names retain historical 42 suffix, actual schema is 46. PostgREST port 54042. Launcher checks resource labels before changes. It refuses older schema; no automatic upgrades.

Stop with `pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -Stop`. Stops managed nodes and containers, retains database. Restart creates new session signing secret, so re-login may be required. Do not remove container or volume as a troubleshooting shortcut.

## Environment and providers
Use `reference/contracts/environment-keys.csv` as a key inventory, and actual `.env.example` files from source for current defaults. Never copy real credentials into frontend. Normal direct backend startup uses `backend/.env`; isolated launcher clears inherited environment and uses generated local settings. Live-provider mode reads a narrow allowlist from backend/.env. Do not confuse these modes.

| Group | Configuration | Safety |
|---|---|---|
| API | HOST, PORT, CORS_ORIGINS, TRUST_PROXY | Loopback development; exact origin; trusted proxy only |
| Auth | JWT_SECRET, JWT_ISSUER, JWT_AUDIENCE | Unique high entropy; separate Admin secret |
| Database | SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY | Server-only; confirm environment before connecting |
| Hunter | HUNTER_API_KEY, Hunter_Lock_Key, HUNTER_DM_* | Keep locked; verified provider period and explicit authorization required |
| Gmail | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, TOKEN_ENCRYPTION_KEY, EMAIL_PROVIDER | Exact callback; 64 hex encryption key; no send authorization from OAuth alone |
| Cost | GMAIL_VERIFIED_ZERO_COST_CLIENT_ID | Must match verified OAuth client; never set merely to bypass cost checks |
| AI | AI_PROVIDER, AI_QUALIFICATION_MODE, OLLAMA_* | Local development only; no silent fallback |
| Observability | AI_OBSERVABILITY, LANGFUSE_* | Optional local receiver; secrets server-only |
| SMTP | PASSWORD_RESET_OTP_SECRET, SMTP_* | Platform recovery independent of Gmail |
| Follow-up | FOLLOWUP_ENABLED, FOLLOWUP_MODE, delay settings | Disabled in default launcher; preserve explicit send authorization |

Do not run `-LiveProviders`, `-HostedRC`, `-AllowHunter10`, `-AllowHunterDM`, `-HostedGmailConnect`, `-ApprovedTestRecipient` or `-Ollama` merely to fix readiness. They change operation authority or enable inference. Read the launcher and provider guard first; obtain explicit approval. Hosted RC disables delivery. Local test recipient guard restricts recipient, not total send count. Provider configuration does not grant unlimited operations.

## Database inspection and migration discipline
Read-only local check (managed container must be running):
```powershell
@'
BEGIN READ ONLY;
SELECT public.bluecode_schema_version();
SELECT code,price_inr,max_icps,max_emails FROM public.plans ORDER BY price_inr;
COMMIT;
'@ | docker --context desktop-linux exec -i bluecode-founder-pg42 psql -X -U postgres -d founder -v ON_ERROR_STOP=1
if($LASTEXITCODE){throw 'Read-only check failed'}
```
Expected schema 46, four catalog rows. Fresh installation uses canonical 01_schema.sql and 02_seed.sql only, with prerequisite roles/extensions as launcher creates. Existing installations use ordered upgrade files after version inspection, backup, disposable populated upgrade test and explicit approval. Do not run all migrations on a fresh schema or rerun seeds on an existing workspace. Historical SQL files are immutable once accepted. Never manually update scores, usage, approvals or reservation outcomes to make a test pass.

## Database backup and recovery checklist
Quiesce authorized writers; confirm exact database identity and version; create custom-format pg_dump using compatible client and binary-safe output (avoid Windows text redirection). For local Docker, write inside the managed container then docker cp to an encrypted backup location. Verify pg_restore --list and SHA256; record date, schema, source environment, tool version and backup custody. Restore to a new isolated database with prerequisite roles/extensions, not the original. Inspect grants, row counts, plan catalog, ownership, receipt and reservation integrity. Keep providers disabled; restored jobs and tokens may be stale. Do not reconnect workers until reconciliation and authorization. Hosted recovery requires provider-specific backup/restore procedure and owner approval. This package contains no database backup or recovery secrets.

## Troubleshooting decision tree
- Port occupied: inspect PID and process; stop only verified managed service. No automatic fallback port.
- Readiness 503: check PostgREST, schema version, catalog and configured dependency; do not bypass readiness.
- 401: refresh once or login; check same hostname and cookie scope. 403: check owner, origin, CSRF and workspace status.
- 409: inspect stale revision, active OAuth attempt or idempotency conflict. Never regenerate operation key blindly.
- OAuth redirect mismatch: compare exact registered URI and launcher canonical callback. Abandoned attempt: use reviewed session-bound cancellation path only; do not delete mailbox or state wholesale.
- AI invalid evidence/URL: inspect workflow and normalized receipt; preserve failed execution history; no repeated inference without approval.
- Provider uncertainty: inspect durable claim and receipt, reconcile under approved SQL contract; never resend to resolve ambiguity.
- Browser startup timeout: check Chrome path, isolated fixture mode, temporary profile and network restrictions. CRLF assertion mismatch: normalize test output, not business semantics.
