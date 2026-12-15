#Requires -Version 7.4
[CmdletBinding()]
param([switch]$Stop, [switch]$NoBrowser, [switch]$Ollama, [switch]$LiveProviders, [switch]$HostedRC,
      [switch]$AllowHunter10, [switch]$AllowHunterDM, [switch]$HostedGmailConnect, [string]$ApprovedTestRecipient='')
if($AllowHunterDM -and (!$HostedRC -or $AllowHunter10 -or $HostedGmailConnect -or $ApprovedTestRecipient)){throw 'Domain Search requires HostedRC alone. Discovery and email must stay locked.'}
if($HostedGmailConnect -and (!$HostedRC -or $AllowHunter10)){throw 'Hosted Gmail connection requires HostedRC with Hunter locked.'}
if($HostedRC){
    if($ApprovedTestRecipient){throw 'Hosted RC disables delivery.'}
    $LiveProviders=$true
}
if (($AllowHunter10 -or $ApprovedTestRecipient) -and !$LiveProviders) { throw 'Provider permissions require -LiveProviders.' }
if ($ApprovedTestRecipient -and $ApprovedTestRecipient -cnotmatch '\A[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\z') {
    throw 'Supply one explicitly approved test address.'
}
$ErrorActionPreference='Stop'
$OutputEncoding=[Text.UTF8Encoding]::new($false)
$homeDir=Join-Path $env:LOCALAPPDATA 'BlueCodeOS\founder-dev'
$state=Join-Path $homeDir 'processes.json'
$web='http://127.0.0.1:5173'
$api='http://127.0.0.1:4000'
if($HostedRC){
    $homeDir=Join-Path $homeDir 'hosted-rc'
    $state=Join-Path $homeDir 'hosted-rc.json'
}
$database='bluecode-founder-pg42'
$rest='bluecode-founder-rest42'
$network='bluecode-founder-local42'
$label='bluecode.owner'
$owner='founder-development-42'
$pgImage='postgres:17'
$restImage='postgrest/postgrest:v12.2.12'
$children=@()
function Invoke-LocalDocker {
    $output=docker --context desktop-linux @args
    if ($LASTEXITCODE) { throw "Docker $($args[0]) failed. Check Docker Desktop (Linux containers)." }
    return $output
}
function Test-ManagedResource($kind,$name) {
    $id=docker --context desktop-linux $kind inspect --format '{{.Id}}' $name 2>$null
    if ($LASTEXITCODE) {return $false}
    $format=if($kind -eq 'network'){'{{index .Labels "bluecode.owner"}}'}else{'{{index .Config.Labels "bluecode.owner"}}'}
    if ((Invoke-LocalDocker $kind inspect --format $format $id) -ne $owner) {throw "Unmanaged Docker resource $name. Refusing to change it."}
    return $true
}
function New-DevSecret { [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) }
function Invoke-DatabaseSql([string]$Sql) {
    $result=$Sql | docker --context desktop-linux exec -i $database psql -X -qAt -U postgres -d founder -v ON_ERROR_STOP=1
    if($LASTEXITCODE){ throw 'Local SQL failed. Existing data was retained. Inspect the local schema before retrying.' }
    return $result
}
function Start-DevNode($directory,$arguments,$settings) {
    $info=[Diagnostics.ProcessStartInfo]::new($node)
    $info.WorkingDirectory=Join-Path $PSScriptRoot $directory
    $info.UseShellExecute=$false
    $info.CreateNoWindow=$true
    $info.Environment.Clear()
    foreach($key in 'SystemRoot','Path','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','ComSpec','PATHEXT') {
        $info.Environment[$key]=[Environment]::GetEnvironmentVariable($key)
    }
    foreach($key in $settings.Keys){$info.Environment[$key]=$settings[$key]}
    foreach($arg in $arguments){$info.ArgumentList.Add($arg)}
    $process=[Diagnostics.Process]::Start($info)
    $script:children+=@{id=$process.Id;started=$process.StartTime.ToUniversalTime().Ticks}
    ConvertTo-Json -InputObject $script:children | Set-Content -LiteralPath $state
    return $process
}
function Wait-LocalService($process,$url,$isApi) {
    for($i=0;$i -lt 45;$i++){
        if($process.HasExited){throw "Node exited ($($process.ExitCode)) before $url was ready. Check dependencies and port conflicts."}
        try {
            $r=Invoke-WebRequest $url -TimeoutSec 3 -MaximumRedirection 0 -NoProxy -SkipHttpErrorCheck
            if($r.StatusCode -eq 200 -and (!$isApi -or ($r.Content|ConvertFrom-Json).status -eq 'ready')){return}
            if($isApi -and $r.StatusCode -eq 503){$reason=($r.Content|ConvertFrom-Json).code}
        } catch {}
        Start-Sleep -Milliseconds 500
    }
    throw "Timeout waiting for $url ($reason). Verify PostgREST, schema 46 and the four seeded plans."
}
function Stop-DevNodes {
    foreach($child in $script:children){
        $proc=Get-Process -Id $child.id -ErrorAction SilentlyContinue
        if($proc -and $proc.ProcessName -eq 'node' -and $proc.StartTime.ToUniversalTime().Ticks -eq $child.started){
            Stop-Process -InputObject $proc
            $proc.WaitForExit(5000) | Out-Null
        }
    }
}
if(!$Stop){
    node (Join-Path $PSScriptRoot 'backend/scripts/check-app-ports.mjs')
    if($LASTEXITCODE){throw 'Application ports unavailable. No processes stopped.'}
}
if(!$HostedRC){
    Get-Command docker -ErrorAction Stop | Out-Null
    Invoke-LocalDocker info --format '{{.OSType}}' | Out-Null
}
if($Stop){
    if(Test-Path $state){$children=@(Get-Content $state -Raw | ConvertFrom-Json); Stop-DevNodes}
    if($HostedRC){Write-Host 'Hosted RC nodes stopped.';return}
    foreach($name in $rest,$database){
        if(Test-ManagedResource container $name){Invoke-LocalDocker stop $name | Out-Null}
    }
    Write-Host 'Founder development stopped. Local database retained.'
    return
}
$node=(Get-Command node -CommandType Application | Select-Object -First 1).Source
if([int](node -p 'process.versions.node.split(".")[0]') -lt 20){throw 'Use Node.js 25.9.0 or a compatible supported runtime.'}
Get-Command npm -ErrorAction Stop | Out-Null
foreach($dir in 'backend','frontend'){
    Push-Location (Join-Path $PSScriptRoot $dir)
    try {
        node --input-type=module -e "import fs from 'node:fs'; const p=JSON.parse(fs.readFileSync('package.json'));for(const k of Object.keys({...p.dependencies,...p.devDependencies}))if(!fs.existsSync('node_modules/'+k+'/package.json'))throw Error('Missing '+k)"
        if($LASTEXITCODE){throw "Missing $dir dependencies. Check the existing installation."}
    } finally {Pop-Location}
}
$ports=if(!$HostedRC){54042}
foreach($port in $ports){
    $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
    try{$listener.Start()}catch{throw "Port $port is occupied. No processes stopped. If this is BlueCode, use -Stop first."}finally{$listener.Stop()}
}
New-Item -ItemType Directory -Force $homeDir | Out-Null
$restStarted=$false
$dbStarted=$false
try{
    if(!$HostedRC){
        if(Test-ManagedResource container $rest){throw 'Existing development REST container. Run with -Stop before restarting.'}
        foreach($image in $pgImage,$restImage){
            docker --context desktop-linux image inspect --format '{{.Id}}' $image 2>$null | Out-Null
            if($LASTEXITCODE){throw "Missing local image. Run docker --context desktop-linux pull $image"}
        }
        if(!(Test-ManagedResource network $network)){Invoke-LocalDocker network create --label "$label=$owner" $network | Out-Null}
        $fresh=!(Test-ManagedResource container $database)
        if($fresh){
            $env:POSTGRES_PASSWORD=New-DevSecret
            Invoke-LocalDocker run -d --name $database --label "$label=$owner" --network $network -e POSTGRES_PASSWORD -e POSTGRES_DB=founder $pgImage | Out-Null
            $dbStarted=$true
        } elseif((Invoke-LocalDocker inspect --format '{{.State.Running}}' $database) -ne 'true'){
            Invoke-LocalDocker start $database | Out-Null
            $dbStarted=$true
        }
        for($i=0;$i -lt 60;$i++){
            docker --context desktop-linux exec $database pg_isready -h 127.0.0.1 -U postgres -d founder *> $null
            if(!$LASTEXITCODE){break}
            Start-Sleep -Milliseconds 500
        }
        if($LASTEXITCODE){throw 'Local PostgreSQL did not start.'}
        if($fresh){
            Write-Host 'Initializing new local development database with schema 46 and reference catalog.'
            Invoke-DatabaseSql 'create role anon; create role authenticated; create role service_role bypassrls; create role founder_rest login noinherit; grant service_role to founder_rest; create schema extensions; create extension pgcrypto schema extensions; grant usage on schema extensions to service_role;' | Out-Null
            foreach($file in '01_schema.sql','02_seed.sql'){
                Invoke-DatabaseSql (Get-Content -Raw (Join-Path $PSScriptRoot "backend/supabase/$file")) | Out-Null
            }
        }
        if((Invoke-DatabaseSql 'select public.bluecode_schema_version();') -ne '46'){throw 'Local database must be schema 46. No automatic upgrades.'}
        $pass=New-DevSecret
        Invoke-DatabaseSql "alter role founder_rest password '$pass';" | Out-Null
        $env:PGRST_DB_URI="postgres://founder_rest:$pass@$database/founder"
        $env:PGRST_JWT_SECRET=New-DevSecret
        Invoke-LocalDocker run -d --rm --name $rest --network $network --label "$label=$owner" -p 127.0.0.1:54042:3000 -e PGRST_DB_URI -e PGRST_JWT_SECRET -e PGRST_DB_SCHEMAS=public $restImage | Out-Null
        $restStarted=$true
    }
    $mode=if($Ollama -and !$LiveProviders){'ollama'}else{'disabled'}
    $backend=Start-DevNode backend @('scripts/founder-dev.mjs') @{
        NODE_ENV='development';DOTENV_CONFIG_PATH='NUL';HOST='127.0.0.1';PORT=([uri]$api).Port;CORS_ORIGINS=$web
        BC_HUNTER_DM=[int]$AllowHunterDM.IsPresent
        BC_HOSTED_RC=[int]$HostedRC.IsPresent
        BC_HOSTED_GMAIL_CONNECT=[int]$HostedGmailConnect.IsPresent
        # Each full-page Founder reload also calls /auth/me. Keep a finite local budget.
        AUTH_RATE_LIMIT='120'
        BC_LIVE_PROVIDERS=[int]$LiveProviders.IsPresent;BC_HUNTER_10=[int]$AllowHunter10.IsPresent
        BC_TEST_RECIPIENT=$ApprovedTestRecipient
        JWT_SECRET=(New-DevSecret);ADMIN_JWT_SECRET=(New-DevSecret);BC_DEV_REST_SECRET=$env:PGRST_JWT_SECRET
        AI_PROVIDER=$mode;OLLAMA_BASE_URL='http://127.0.0.1:11400';AI_OBSERVABILITY='disabled';FOLLOWUP_ENABLED='false'
    }
    Wait-LocalService $backend "$api/api/ready" $true
    if($LiveProviders){
        $availability=(Invoke-RestMethod "$api/api/ready" -NoProxy -MaximumRedirection 0).localProviders
        if(!$availability){throw 'Live provider controls unavailable.'}
        Write-Host "Local live providers only. $(ConvertTo-Json $availability -Compress)"
    }
    $frontend=Start-DevNode frontend @('node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',([uri]$web).Port.ToString(),'--strictPort') @{
        NODE_ENV='development';BLUECODE_ISOLATED_DEV='1';VITE_BLUECODE_LOCAL='true';VITE_LOCAL_LIVE=[int]$LiveProviders.IsPresent;VITE_API_URL="$api/api";VITE_USE_MOCK='false'
    }
    Wait-LocalService $frontend "$web/login" $false
} catch {
    Stop-DevNodes
    if($restStarted){Invoke-LocalDocker stop $rest | Out-Null}
    if($dbStarted){Invoke-LocalDocker stop $database | Out-Null}
    throw
} finally {
    $env:PGRST_DB_URI=$null
    $env:PGRST_JWT_SECRET=$null
    $env:POSTGRES_PASSWORD=$null
}
Write-Host "Founder $web/login | Express $api/api/health | Readiness $api/api/ready"
if(!$LiveProviders){Write-Host "Local data only. AI $mode. Gmail, Hunter, SMTP and workers disabled."}
if($HostedRC){Write-Host 'Hosted test database. Stop with pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -HostedRC -Stop'}
else{Write-Host 'Stop with pwsh -NoProfile -File .\Start-BlueCode-Dev.ps1 -Stop'}
if(!$NoBrowser){
    # A separate browser profile keeps development cookies away from other local apps.
    $chrome=Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
    if(Test-Path $chrome){
        Start-Process -FilePath $chrome -ArgumentList @("--user-data-dir=`"$homeDir\browser`"",'--no-first-run','--no-default-browser-check',"$web/login")
    } else { Start-Process "$web/login" }
}
