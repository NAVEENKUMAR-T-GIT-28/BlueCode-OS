# Consolidated local regression
Run in a dedicated PowerShell session from repository root after installing dependencies. Inspect wrapper and fixture source before execution. Requires main branch, historical Git object 56ae790, PostgreSQL 18 tools, Node and Chrome. No live switches. Build to a temporary directory rather than overwriting existing dist. The browser script resolves dist relative to working directory. These commands reproduce the reported gate; they have not been executed in this documentation-generation environment.
```powershell
& {
 $ErrorActionPreference='Stop'
 pwsh -NoProfile -File backend/scripts/verify-qualification.ps1 -NodeChecks -IncludeE2E
 if($LASTEXITCODE){throw 'Backend regression failed'}
 node --test frontend/tests/*.test.mjs
 if($LASTEXITCODE){throw 'Founder unit tests failed'}
 node backend/scripts/validate-openapi.js
 if($LASTEXITCODE){throw 'OpenAPI validation failed'}
 Push-Location frontend
 try {
   $env:BLUECODE_ISOLATED_DEV='1'
   $env:VITE_USE_MOCK='false'
   $env:VITE_API_URL='/api'
   $env:VITE_LOCAL_LIVE='1'
   $spec=(Resolve-Path tests/analytics-browser.mjs).Path
   $out=Join-Path $env:TEMP ('BlueCode-verify-'+[guid]::NewGuid().ToString('N'))
   npm run build -- --outDir (Join-Path $out 'dist')
   if($LASTEXITCODE){throw 'Build failed'}
   Push-Location $out
   try {node $spec; if($LASTEXITCODE){throw 'Browser regression failed'}}
   finally {Pop-Location}
   Write-Host "Retained build evidence: $out"
 } finally {Pop-Location}
 git diff --check
 if($LASTEXITCODE){throw 'Whitespace failure'}
 git status -sb
}
```
Expected baseline: 304 backend passes, one intentional skip, 24 Founder unit passes, 10 analytics browser checkpoints. Wrapper performs populated upgrade and fresh install, synthetic E2E, concurrency, ownership and cleanup. Test counts can change only with reviewed source changes. Do not pass -LiveOllamaBaseUrl. Browser fixture requires Chrome; BC_CHROME can point to installed binary. Review other browser suites in frontend/tests before running, since they have distinct prerequisites. No actual provider or acceptance workspace writes are needed.
