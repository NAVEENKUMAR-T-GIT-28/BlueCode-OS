$ErrorActionPreference='Stop'
$source=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $source
foreach($port in @(4199,5172)){if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw "Port $port already occupied; stop existing preview first"}}
$target=Join-Path $env:TEMP ('BlueCode-NX07-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $target | Out-Null
foreach($name in @('src','public','package.json','package-lock.json','next.config.mjs','postcss.config.mjs')) { Copy-Item -LiteralPath (Join-Path $source $name) -Destination $target -Recurse }
Set-Location $target
$files=@{'RouteGate.jsx'='src/features/auth/RouteGate.jsx';'client.js'='src/shared/api/client.js';'useFounderRead.js'='src/shared/hooks/useFounderRead.js';'AuthProvider.jsx'='src/features/auth/AuthProvider.jsx';'next.config.mjs'='next.config.mjs';'mock-server.mjs'='mock-server.mjs';'fixtures.mjs'='fixtures.mjs'}
foreach($name in $files.Keys){Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $files[$name] -Force}
'export const liveApiEnabled = true;' | Set-Content src/config/passive.js -Encoding utf8
$p='src/components/founder-shell.jsx'
(Get-Content $p -Raw).Replace('Passive development · API disabled','MOCK ONLY · Synthetic data').Replace('Passive preview','Mock preview').Replace('Passive development','Mock preview') | Set-Content $p -Encoding utf8
$p='src/app/layout.js'
(Get-Content $p -Raw).Replace('<body><AuthProvider>{children}</AuthProvider></body>','<body><div className="mock-preview-warning" style={{position:"static",background:"#fef3c7",color:"#78350f",padding:8,pointerEvents:"none"}}>MOCK ONLY — DO NOT ENTER REAL CREDENTIALS</div><AuthProvider>{children}</AuthProvider></body>') | Set-Content $p -Encoding utf8
Add-Content -LiteralPath 'src/app/globals.css' -Value '.mock-preview-warning{height:28px;box-sizing:border-box;font-size:11px;line-height:12px;text-align:center}.bc-shell{height:calc(100dvh - 28px)!important}'
npm ci --no-audit --no-fund
if($LASTEXITCODE){throw 'npm ci failed'}
$backend=Start-Process -FilePath (Get-Command node).Source -ArgumentList 'mock-server.mjs' -WorkingDirectory $target -PassThru
try {
 Start-Sleep -Seconds 1
 if($backend.HasExited){throw 'Mock API failed to bind'}
 $health=Invoke-RestMethod 'http://127.0.0.1:4199/health'
 if(!$health.mock){throw 'Mock health failed'}
 Write-Host "Mock preview: http://127.0.0.1:5172/dashboard — Ctrl+C to stop. Temporary copy: $target"
 $env:NEXT_PUBLIC_BLUECODE_MOCK_EVIDENCE='true'
 & node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 5172
} finally {if(!$backend.HasExited){Stop-Process -Id $backend.Id};Set-Location $source}
