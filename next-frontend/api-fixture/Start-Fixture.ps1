$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
foreach ($port in @(5172,4199)) { if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port occupied" } }
$server=Start-Process -FilePath (Get-Command node).Source -ArgumentList 'api-fixture/server.mjs' -PassThru -NoNewWindow
$previous=$env:NEXT_PUBLIC_BLUECODE_FIXTURE
try {
 $env:NEXT_PUBLIC_BLUECODE_FIXTURE='1'
 & node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 5172
 if ($LASTEXITCODE -ne 0) { throw 'Fixture frontend failed' }
} finally {
 $env:NEXT_PUBLIC_BLUECODE_FIXTURE=$previous
 if (!$server.HasExited) { Stop-Process -Id $server.Id }
}
