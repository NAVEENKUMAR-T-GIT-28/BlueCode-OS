# Operations and verification

| Service | Fixed local port |
|---|---:|
| Next.js | 5172 |
| Original Founder | 5173 |
| Admin | 5174 |
| Express | 4000 |
| Synthetic HTTP fixture | 4199 |
| Disposable PostgREST | 54042 |

Canonical API `http://127.0.0.1:4000/api`. No automatic port fallback. Original Gmail callback remains on 5173. Production cutover to 5173 requires separate approval.

Default passive; fixture and restricted modes are explicit development-only and mutually exclusive. Fixture uses `next-frontend/api-fixture/Start-Fixture.ps1`. Restricted stack requires local Docker Desktop Linux engine, existing postgres:17 and postgrest/postgrest:v12.2.12 images, installed dependencies, Chrome and free ports. No development env files in Next directory. No image pulls or unrelated process termination. See original report for prerequisites and cleanup.

```powershell
Set-Location "$HOME\Downloads\Bluecode-OS"
node next-frontend/scripts/restricted-preflight.mjs
node backend/scripts/restricted-launch.mjs
node backend/scripts/restricted-browser.mjs
node --test backend/tests/restricted-api-policy.test.js backend/tests/restricted-db.test.js backend/tests/restricted-launch.test.js
Push-Location next-frontend
node --test --test-concurrency=1 tests/*.test.js
npm run build
node scripts/verify-release.mjs
Pop-Location
```
Stop on any nonzero exit; commands above are a reference sequence, not an automatic fail-fast script. Restricted runtime creates disposable resources, verifies schema and plans, allows exact reads and login/refresh/logout only, and cleans owned resources. DB internal/unpublished; REST alone joins ingress bridge, exact loopback binding. Fetch wrapper and browser interception do not constitute OS-level isolation. No workers or live provider calls. Session/audit writes occur only in disposable DB.

## Failure recovery
Occupied port: identify owner, do not kill automatically. REST readiness: verify actual loopback mapping and schema RPC, not merely container running. Missing Next manifest: check installed Next internal entry point and development flag. Upgrade Next only with revalidation. Failed session restore: fail closed, no fallback identity. Failed write acknowledgement: reconcile authoritative state before retry; do not replay blindly.
