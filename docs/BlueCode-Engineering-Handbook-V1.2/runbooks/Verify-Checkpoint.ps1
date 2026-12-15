# Read-only repository verification. Run with pwsh from the recovered repo.
param([string]$Repo=(Get-Location).Path)
$ErrorActionPreference='Stop'
Push-Location $Repo
try {
 if((git rev-parse HEAD) -ne '8bb5bc3fc438e4c9b4ef6955270ada739537cc04'){throw 'Unexpected HEAD'}
 if((git branch --show-current) -ne 'main'){throw 'Unexpected branch'}
 if((git rev-list -n 1 checkpoint/rc1-phase10-internal-verified) -ne (git rev-parse HEAD)){throw 'Unexpected tag'}
 if(git status --porcelain){throw 'Dirty working tree'}
 git cat-file -t '56ae790:backend/supabase/01_schema.sql'
 if($LASTEXITCODE){throw 'Historical schema missing'}
 git diff --check
 if($LASTEXITCODE){throw 'Whitespace failure'}
 Write-Host 'PASS: checkpoint verified' -ForegroundColor Green
} finally {Pop-Location}
