#requires -Version 7.0
# Run in a new pwsh process. Optional real inference uses only local Ollama and Langfuse.
# Default verifies through 3A.4. Select synthetic E2E with -IncludeE2E or
# synthetic plus live E2E with -LiveOllamaBaseUrl http://127.0.0.1:11400.
param([string]$LiveOllamaBaseUrl, [switch]$RecoveryOnly, [switch]$IncludeE2E, [switch]$DiscoveryOnly, [switch]$EmailOnly, [switch]$OwnershipOnly, [switch]$NodeChecks)
if ($EmailOnly) {
 if ($DiscoveryOnly) { throw 'Select one verification mode' }
 $DiscoveryOnly=$true
}
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
Set-Location (Join-Path $PSScriptRoot '..')
if ((git rev-parse --show-toplevel) -ne (Split-Path (Get-Location).Path -Parent).Replace('\','/')) { throw 'Unexpected repository' }
if ((git branch --show-current) -ne 'main') { throw 'Expected main branch' }
$schema21='56ae790:backend/supabase/01_schema.sql'
if ((git cat-file -t $schema21) -ne 'blob' -or $LASTEXITCODE -ne 0) { throw "Missing historical schema: $schema21" }
$runE2E=$IncludeE2E -or $LiveOllamaBaseUrl
if ($RecoveryOnly -and $runE2E) { throw 'Recovery checks are local fixtures only' }
if ($runE2E -and !(Test-Path -LiteralPath 'tests/qualification-e2e.mjs' -PathType Leaf)) { throw 'Missing qualification E2E fixture' }
$env:RUN_DB_INTEGRATION='false'
$env:DOTENV_CONFIG_PATH='NUL'
$env:SUPABASE_URL='https://fixture.invalid'
$env:SUPABASE_SERVICE_ROLE_KEY='test-only-key'
$env:JWT_SECRET='test-only-fixture-secret-with-at-least-32-chars'
$env:NODE_ENV='test'
$env:AI_OBSERVABILITY='disabled'
if ($LiveOllamaBaseUrl -and $LiveOllamaBaseUrl -notmatch '^http://127\.0\.0\.1:[0-9]{1,5}$') {
  throw 'Use an explicit loopback Ollama URL'
}
function Assert-VerificationStep([string]$Step) { if($LASTEXITCODE -ne 0){throw "$Step failed"} }
if ($OwnershipOnly) {
  if ($DiscoveryOnly -or $RecoveryOnly -or $runE2E) { throw 'Select one verification mode' }
  node --check tests/ai-ownership.mjs
  Assert-VerificationStep 'Ownership harness syntax'
} elseif ($DiscoveryOnly) {
  if ($RecoveryOnly -or $runE2E) { throw "Choose one verification mode" }
  node --check tests/discovery-db.mjs
  Assert-VerificationStep "Discovery syntax"
} elseif ($RecoveryOnly) {
  node --check tests/qualification-concurrency.mjs
  Assert-VerificationStep 'Recovery harness syntax'
  node --test tests/ai-runtime-accounting.test.js tests/ai-runtime-integration.test.js
  Assert-VerificationStep 'Runtime accounting and replay'
} else {
if ($NodeChecks) {
  # Direct equivalents of package.json scripts for offline fixture verification.
  node scripts/check.js
  Assert-VerificationStep 'JavaScript syntax'
  node --test tests/app-import.test.js
} else {
  if ((pnpm --version) -ne '9.15.0') { throw 'Resolve the backend packageManager pin before running checks' }
  pnpm check
}
Assert-VerificationStep 'Syntax and import'
node --test tests/core-readiness.test.js
Assert-VerificationStep 'Readiness'
if ($NodeChecks) { node scripts/validate-openapi.js } else { pnpm openapi:validate }
Assert-VerificationStep 'OpenAPI structure'
node --test tests/openapi.test.js
Assert-VerificationStep 'OpenAPI tests'
$tests=@(Get-ChildItem ./tests/ai-runtime-*.test.js | ForEach-Object { $_.FullName })
if(!$tests.Count){throw 'Missing AI tests'}
node --test $tests
Assert-VerificationStep 'AI runtime'
}
$canonical=(Get-Content -Raw supabase/01_schema.sql).Replace("`r","").TrimEnd()
$deployed=(Get-Content -Raw supabase/upgrade_21_to_22.sql).Replace("`r","").TrimEnd()
$upgrade=(Get-Content -Raw supabase/upgrade_22_to_23.sql).Replace("`r","").TrimEnd()
if (!$canonical.Contains($deployed)) {throw 'Deployed schema 22 differs'}
$next=(Get-Content -Raw supabase/upgrade_23_to_24.sql).Replace("`r","").TrimEnd()
$latest=(Get-Content -Raw supabase/upgrade_24_to_25.sql).Replace("`r","").TrimEnd()
$oauth=(Get-Content -Raw supabase/upgrade_25_to_26.sql).Replace("`r","").TrimEnd()
$mailbox=(Get-Content -Raw supabase/upgrade_26_to_27.sql).Replace("`r","").TrimEnd()
$emailUsage=(Get-Content -Raw supabase/upgrade_27_to_28.sql).Replace("`r","").TrimEnd()
$revisions=(Get-Content -Raw supabase/upgrade_28_to_29.sql).Replace("`r","").TrimEnd()
$conversation=(Get-Content -Raw supabase/upgrade_29_to_30.sql).Replace("`r","").TrimEnd()
$followups=(Get-Content -Raw supabase/upgrade_30_to_31.sql).Replace("`r","").TrimEnd()
$analytics=(Get-Content -Raw supabase/upgrade_31_to_32.sql).Replace("`r","").TrimEnd()
$recovery=(Get-Content -Raw supabase/upgrade_32_to_33.sql).Replace("`r","").TrimEnd()
$lifecycle=(Get-Content -Raw supabase/upgrade_33_to_34.sql).Replace("`r","").TrimEnd()
$accounting=(Get-Content -Raw supabase/upgrade_34_to_35.sql).Replace("`r","").TrimEnd()
$ownership=(Get-Content -Raw supabase/upgrade_35_to_36.sql).Replace("`r","").TrimEnd()
$results=(Get-Content -Raw supabase/upgrade_36_to_37.sql).Replace("`r","").TrimEnd()
$applications=(Get-Content -Raw supabase/upgrade_37_to_38.sql).Replace("`r","").TrimEnd()
$commercial=(Get-Content -Raw supabase/upgrade_38_to_39.sql).Replace("`r","").TrimEnd()
$suppression=(Get-Content -Raw supabase/upgrade_39_to_40.sql).Replace("`r","").TrimEnd()
$tracking=(Get-Content -Raw supabase/upgrade_40_to_41.sql).Replace("`r","").TrimEnd()
$hunterBilling=(Get-Content -Raw supabase/upgrade_45_to_46.sql).Replace("`r","").TrimEnd()
$hunterCapacity=(Get-Content -Raw supabase/upgrade_44_to_45.sql).Replace("`r","").TrimEnd()
$controlledDM=(Get-Content -Raw supabase/upgrade_43_to_44.sql).Replace("`r","").TrimEnd()
$founderFit=(Get-Content -Raw supabase/upgrade_42_to_43.sql).Replace("`r","").TrimEnd()
$review=(Get-Content -Raw supabase/upgrade_41_to_42.sql).Replace("`r","").TrimEnd()
if (!$canonical.Contains($upgrade) -or !$canonical.Contains($next) -or !$canonical.Contains($latest) -or !$canonical.Contains($oauth) -or !$canonical.Contains($mailbox) -or !$canonical.Contains($emailUsage) -or !$canonical.Contains($revisions) -or !$canonical.Contains($conversation) -or !$canonical.Contains($followups) -or !$canonical.Contains($analytics) -or !$canonical.Contains($recovery) -or !$canonical.Contains($lifecycle) -or !$canonical.Contains($accounting) -or !$canonical.Contains($ownership) -or !$canonical.Contains($results) -or !$canonical.Contains($applications) -or !$canonical.Contains($commercial) -or !$canonical.Contains($suppression) -or !$canonical.Contains($tracking) -or !$canonical.Contains($review) -or !$canonical.Contains($founderFit) -or !$canonical.Contains($controlledDM) -or !$canonical.Contains($hunterCapacity) -or !$canonical.EndsWith($hunterBilling,[StringComparison]::Ordinal)) {throw 'Schema and upgrade differ'}

$name='bc03-3a3-'+[guid]::NewGuid().ToString('N')
$root=Join-Path $env:TEMP $name
$dataDir=Join-Path $root 'data'
$port=0
$pass=Join-Path $root 'local-only'
function Assert-LocalCommand {if($LASTEXITCODE -ne 0){throw "Failed $LASTEXITCODE"}}

if ((initdb --version) -notmatch 'PostgreSQL.*18\.') { throw 'Use PostgreSQL 18' }
if (Test-Path -LiteralPath $root) { throw 'Temporary path already exists' }
$probe=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,$port)
$probe.Start()
$port=$probe.LocalEndpoint.Port
$probe.Stop()
$pgArgs=@('-X','-w','-h','127.0.0.1','-p',"$port",'-U','bc03_local','-v','ON_ERROR_STOP=1')
New-Item -ItemType Directory -Path $root | Out-Null
$savedPassword=$env:PGPASSWORD
$env:PGPASSWORD=[guid]::NewGuid().ToString('N')
[IO.File]::WriteAllText($pass,$env:PGPASSWORD)
$started=$false
try {
 initdb -D $dataDir -U bc03_local --auth=scram-sha-256 --pwfile=$pass -E UTF8 --locale=C --no-sync | Out-Null
 Assert-LocalCommand
 pg_ctl -D $dataDir -l "$root\log" -o "-h 127.0.0.1 -p $port" -w start
 Assert-LocalCommand
 $started=$true
 $actual=psql @pgArgs -d postgres -Atc "show data_directory"
 Assert-LocalCommand
 if ([IO.Path]::GetFullPath($actual) -ne $dataDir) { throw 'Wrong database' }
 psql @pgArgs -d postgres -c 'select inet_server_addr(),inet_server_port(),version()' -c 'create role anon; create role authenticated; create role service_role bypassrls;' -c 'create database upgrade_test' -c 'create database fresh_test'
 Assert-LocalCommand
 foreach($database in @('upgrade_test','fresh_test')) {
  psql @pgArgs -d $database -c 'create schema extensions; create extension pgcrypto schema extensions; grant usage on schema extensions to service_role;'
  Assert-LocalCommand
 }

 # Use the original checkpoint, never the current schema as an upgrade.
 git show $schema21 | Set-Content -LiteralPath "$root\schema21.sql" -Encoding utf8NoBOM
 Assert-LocalCommand
 psql @pgArgs -q -d upgrade_test -f "$root\schema21.sql" -f supabase/02_seed.sql -c 'select public.bluecode_schema_version()'
 Assert-LocalCommand
@'
set role service_role;
insert into startups(id,company_name,setup_complete,product,problem_solved) values(gen_random_uuid(),'Fixture',true,'Product','Problem') returning id as sid \gset
insert into users(startup_id,name,email,password_hash) values(:'sid','Synthetic',:'sid'||'@example.invalid','unused') returning id as actor \gset
insert into subscriptions(startup_id,plan_code,ends_at) values(:'sid','trial',now()+interval '1 day');
select (public.founder_manage_icp(:'sid',:'actor',null,'{"industries":["IT"],"roles":["Owner"],"company_size":"11-50","geography":"India","pain_points":"Time","target_company_types":"B2B","name":"Test","objective":"Book qualified discovery conversations"}',null)).id as iid \gset
select (public.founder_manage_icp(:'sid',:'actor',:'iid',null,updated_at)).approved_at as approved from icps where id=:'iid' \gset
insert into prospects(startup_id,company,industry,location,company_size,description) values(:'sid','Synthetic','IT','India','11-50','B2B company') returning id as pid \gset
insert into prospect_icps values(:'sid',:'pid',:'iid',default);
update icps set geography='Edited' where id=:'iid';
select is_approved,approved_at=updated_at as current_revision from icps where id=:'iid';
select public.begin_fit_evaluation(:'sid',:'actor',:'pid',:'iid',null,'stale') #>> '{input,criteria,geography,0}' as accepted_geography;
select status,icp_revision=:'approved' as used_old_approval from prospect_evaluations where startup_id=:'sid';
select (public.founder_manage_icp(:'sid',:'actor',null,
  (to_jsonb(i) || '{"name":"Unchanged","geography":"India"}'::jsonb),null)).id as kept from icps i where id=:'iid' \gset
select (public.founder_manage_icp(:'sid',:'actor',:'kept',null,updated_at)).is_approved from icps where id=:'kept';
insert into prospect_icps values(:'sid',:'pid',:'kept',default);
-- Real schema 21 reservations carried across both upgrades.
select public.begin_fit_evaluation(:'sid',:'actor',:'pid',:'kept',null,'prior-jobless')->>'evaluationId' as prior \gset
insert into prospects(startup_id,company) values(:'sid','Job fixture') returning id as other \gset
insert into prospect_icps values(:'sid',:'other',:'kept',default);
insert into discovery_jobs(startup_id,icp_id,criteria_snapshot,request_key,requested_count)
values(:'sid',:'kept','{}','prior-job',25) returning id as job \gset
select public.begin_fit_evaluation(:'sid',:'actor',:'other',:'kept',:'job','prior-linked')->>'evaluationId' as linked \gset
'@ | psql @pgArgs -d upgrade_test
 Assert-LocalCommand
 $catalog='select md5(jsonb_agg(p order by code)::text) from plans p'
 $before=psql @pgArgs -d upgrade_test -Atc $catalog
 Assert-LocalCommand
 $history='select md5(jsonb_agg(e order by id)::text) from prospect_evaluations e'
 $prior=psql @pgArgs -d upgrade_test -Atc $history
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_21_to_22.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_22_to_23.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_23_to_24.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_24_to_25.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_25_to_26.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_26_to_27.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_27_to_28.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_28_to_29.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_29_to_30.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_30_to_31.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_31_to_32.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_32_to_33.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_33_to_34.sql
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_34_to_35.sql
 Assert-LocalCommand
 # Retain both unresolved legacy outcomes and settled receipts during 35 -> 36.
 $legacySeed=@'
set role service_role;
insert into startups(company_name) values('Legacy AI') returning id as tenant \gset
insert into users(startup_id,name,email,password_hash) values(:'tenant','Fixture',:'tenant'||'@example.invalid','unused') returning id as founder \gset
insert into subscriptions(startup_id,plan_code,ends_at) values(:'tenant','trial',now()+interval '1 day');
select reserve_ai_execution(:'tenant',:'founder','legacy-'||state,'outreach.generate','1','fixture')
 from unnest(array['pending','uncertain','confirmed']) state;
select settle_ai_execution(:'tenant',:'founder','legacy-'||state,state,'{"inputTokens":1,"outputTokens":2,"totalTokens":3,"latencyMs":1}')
 from unnest(array['uncertain','confirmed']) state;
'@
 $legacySeed | psql @pgArgs -q -d upgrade_test
 Assert-LocalCommand
 $usageHistory="select md5(jsonb_agg(jsonb_strip_nulls(to_jsonb(u)) order by id)::text) from usage_events u"
 $oldUsage=psql @pgArgs -d upgrade_test -Atc $usageHistory
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_35_to_36.sql
 Assert-LocalCommand
 $newUsage=psql @pgArgs -d upgrade_test -Atc $usageHistory
 Assert-LocalCommand
 if (!$oldUsage -or $oldUsage -ne $newUsage) {throw 'Migration changed historical usage'}
 $repeat36=psql @pgArgs -d upgrade_test -f supabase/upgrade_35_to_36.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$repeat36" -notmatch 'Expected schema 35') {throw 'Repeat upgrade 36'}
 'PASS schema 35 historical AI operations retained and repeated migration refused'
 $before37=psql @pgArgs -d upgrade_test -Atc $usageHistory
 Assert-LocalCommand
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_36_to_37.sql
 Assert-LocalCommand
 $after37=psql @pgArgs -d upgrade_test -Atc $usageHistory
 Assert-LocalCommand
 if ($before37 -ne $after37) {throw 'Migration 37 changed historical usage'}
 'PASS B2 schema 37 historical accounting unchanged'
 # A committed B2 result and an unbound pending claim must survive schema 38.
 @'
set role service_role;
insert into startups(company_name) values('B2 history') returning id as sid \gset
insert into users(startup_id,name,email,password_hash) values(:'sid','Fixture',:'sid'||'@example.invalid','unused') returning id as actor \gset
insert into subscriptions(startup_id,plan_code,ends_at) values(:'sid','trial',now()+interval '1 day');
select claim_ai_execution(:'sid',:'actor','history37','outreach.generate','1','fixture',repeat('c',64),repeat('a',32))->>'token' as token \gset
select dispatch_ai_execution(:'sid',:'actor','history37',:'token');
select complete_ai_execution(:'sid',:'actor','history37',:'token','{"inputTokens":1,"outputTokens":2,"totalTokens":3,"latencyMs":4}','{"fixture":true}');
select claim_ai_execution(:'sid',:'actor','pending37','outreach.generate','1','fixture',repeat('b',64),repeat('a',32))->>'status';
'@ | psql @pgArgs -q -d upgrade_test
 Assert-LocalCommand
 # Reapply only on the disposable upgrade path, after committed execution fixtures.
 $snapshot37=@'
select public.bluecode_schema_version(),
 (select md5(jsonb_agg(to_jsonb(u) order by u.id)::text) from public.usage_events u),
 (select md5(jsonb_agg(to_jsonb(r) order by r.execution_id)::text) from public.ai_execution_results r);
'@
 $saved37=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($saved37 -notmatch '^37\|[a-f0-9]{32}\|' -or ($OwnershipOnly -and $saved37.EndsWith('|'))) { throw 'Missing schema 37 replay fixtures' }
 $repeat37=psql @pgArgs -d upgrade_test -f supabase/upgrade_36_to_37.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat37 -join ' ') -notmatch 'Expected schema 36') { throw 'Expected schema 37 replay rejection at schema 36 precondition' }
 $after37=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($after37 -cne $saved37) { throw 'Schema 37 replay changed version, accounting or results' }
 Write-Host 'PASS schema 37 replay rejected (Expected schema 36), version, accounting and results unchanged'
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_37_to_38.sql
 Assert-LocalCommand
 $upgraded=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($upgraded -cne ($saved37 -replace '^37','38')) { throw 'Schema 38 changed B2 history' }
 $bindings=psql @pgArgs -d upgrade_test -Atc 'select count(*) from ai_business_applications'
 Assert-LocalCommand
 if ($bindings -ne '0') { throw 'Historical execution adopted' }
 'PASS schema 38 historical receipts, pending claim and private results unchanged, zero backfill'
 $retained=psql @pgArgs -d upgrade_test -Atc $history
 Assert-LocalCommand
 if (!$prior -or $prior -ne $retained) {throw 'Migration changed evaluation history'}
 'PASS schema 21 in-flight rows unchanged across upgrades'
 # Preserve the original zero-binding checks. Exercise real B3 states on a
 # disposable copy of the populated schema 38 database before upgrading it.
 if ($DiscoveryOnly -and !$EmailOnly) {
   psql @pgArgs -d postgres -c 'create database compat_test template upgrade_test'
   Assert-LocalCommand
   node tests/ai-upgrade-compat.mjs $port compat_test $dataDir before
   Assert-LocalCommand
   $snapshotCde=$snapshot37.Replace('public.bluecode_schema_version(),','public.bluecode_schema_version(), (select md5(jsonb_agg(to_jsonb(a) order by a.id)::text) from public.ai_business_applications a),')
   $beforeCde=psql @pgArgs -d compat_test -Atc $snapshotCde
   Assert-LocalCommand
   psql @pgArgs -d compat_test -q -f supabase/upgrade_38_to_39.sql
   Assert-LocalCommand
   $v39=psql @pgArgs -d compat_test -Atc $snapshotCde
   Assert-LocalCommand
   if ($beforeCde -notmatch '^38\|' -or $v39 -cne ($beforeCde -replace '^38','39')) {throw 'Historical accounting changed in schema 39'}
   'PASS schema 39 historical accounting, applications and private results unchanged'
   node tests/ai-upgrade-compat.mjs $port compat_test $dataDir after
   Assert-LocalCommand
 }
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_38_to_39.sql
 Assert-LocalCommand
 $v39=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v39 -cne ($saved37 -replace '^37','39')) {throw 'Historical accounting changed in schema 39'}
 'PASS schema 39 historical accounting and private results unchanged'
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_39_to_40.sql
 Assert-LocalCommand
 $v40=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v40 -cne ($v39 -replace '^39','40')) {throw 'Historical accounting changed in schema 40'}
 $repeat40=psql @pgArgs -d upgrade_test -f supabase/upgrade_39_to_40.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat40 -join ' ') -notmatch 'Expected schema 39') {throw 'Expected schema 40 replay rejection'}
 $after40=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($after40 -cne $v40) {throw 'Schema 40 replay changed data'}
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_40_to_41.sql
 Assert-LocalCommand
 $v41=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v41 -cne ($v40 -replace '^40','41')) {throw 'Historical accounting changed in schema 41'}
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_41_to_42.sql
 Assert-LocalCommand
 $v42=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v42 -cne ($v41 -replace '^41','42')) {throw 'Historical accounting changed in schema 42'}
 $repeat42=psql @pgArgs -d upgrade_test -f supabase/upgrade_41_to_42.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat42 -join ' ') -notmatch 'Expected schema 41') {throw 'Expected schema 42 replay rejection'}
 $after42=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($after42 -cne $v42) {throw 'Schema 42 replay changed data'}
 'PASS schema 42 upgrade, replay refusal and historical accounting'
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_42_to_43.sql
 Assert-LocalCommand
 $v43=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v43 -cne ($v42 -replace '^42','43')) {throw 'Historical accounting changed in schema 43'}
 $repeat43=psql @pgArgs -d upgrade_test -f supabase/upgrade_42_to_43.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat43 -join ' ') -notmatch 'Expected schema 42') {throw 'Expected schema 43 replay rejection'}
 'PASS schema 43 upgrade, replay refusal and historical accounting'
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_43_to_44.sql
 Assert-LocalCommand
 $v44=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v44 -cne ($v43 -replace '^43','44')) {throw 'Historical accounting changed in schema 44'}
 $repeat44=psql @pgArgs -d upgrade_test -f supabase/upgrade_43_to_44.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat44 -join ' ') -notmatch 'Expected schema 43') {throw 'Expected schema 44 replay rejection'}
 'PASS schema 44 upgrade, replay refusal and historical accounting'
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_44_to_45.sql
 Assert-LocalCommand
 $v45=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v45 -cne ($v44 -replace '^44','45')) {throw 'Historical accounting changed in schema 45'}
 $repeat45=psql @pgArgs -d upgrade_test -f supabase/upgrade_44_to_45.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat45 -join ' ') -notmatch 'Expected schema 44') {throw 'Expected schema 45 replay rejection'}
 'PASS schema 45 upgrade, replay refusal and historical accounting'
 psql @pgArgs -d upgrade_test -q -f supabase/upgrade_45_to_46.sql
 Assert-LocalCommand
 $v46=psql @pgArgs -d upgrade_test -Atc $snapshot37
 Assert-LocalCommand
 if ($v46 -cne ($v45 -replace '^45','46')) {throw 'Historical accounting changed in schema 46'}
 $repeat46=psql @pgArgs -d upgrade_test -f supabase/upgrade_45_to_46.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat46 -join ' ') -notmatch 'Expected schema 45') {throw 'Expected schema 46 replay rejection'}
 'PASS schema 46 upgrade, replay refusal and historical accounting'
 psql @pgArgs -d fresh_test -q -f supabase/01_schema.sql -f supabase/02_seed.sql
 Assert-LocalCommand
 foreach($database in @('upgrade_test','fresh_test')) {
   $after=psql @pgArgs -d $database -Atc $catalog
   Assert-LocalCommand
   if(!$before -or $before -ne $after){throw 'Catalog changed'}
   psql @pgArgs -d $database -f tests/analytics-projections.sql
   Assert-LocalCommand
   Write-Host "B2 focused SQL: $database"
   psql @pgArgs -d $database -f tests/ai-execution-results.sql
   Assert-LocalCommand
   Write-Host "B3 binding SQL: $database"
   psql @pgArgs -d $database -f tests/ai-applications.sql
   Assert-LocalCommand
   if ($OwnershipOnly) {
     psql @pgArgs -d $database -f tests/subscription-accounting.sql -f tests/qualification-integrity.sql -f tests/qualification-tenants.sql
     Assert-LocalCommand
     node tests/qualification-concurrency.mjs $port $database $dataDir
     Assert-LocalCommand
     node tests/qualification-e2e.mjs $port $database $dataDir
     Assert-LocalCommand
     continue
   }
   psql @pgArgs -d $database -f tests/subscription-lifecycle.sql
   Assert-LocalCommand
   psql @pgArgs -d $database -f tests/subscription-accounting.sql
   Assert-LocalCommand
   if ($RecoveryOnly) {
     node tests/qualification-concurrency.mjs $port $database $dataDir --recovery-only
     Assert-LocalCommand
     continue
   }
   if ($EmailOnly) {
     node tests/discovery-db.mjs $port $database $dataDir --email-only
     Assert-LocalCommand
     continue
   }
   node tests/discovery-db.mjs $port $database $dataDir
   Assert-LocalCommand
   if ($DiscoveryOnly) { continue }
   psql @pgArgs -d $database -f tests/qualification-integrity.sql
   Assert-LocalCommand
   psql @pgArgs -d $database -f tests/qualification-tenants.sql
   Assert-LocalCommand
   node tests/qualification-concurrency.mjs $port $database $dataDir
   Assert-LocalCommand
   if (!$runE2E) { continue }
   if ($LiveOllamaBaseUrl -and $database -eq 'fresh_test') {
     node --env-file=.env tests/qualification-e2e.mjs $port $database $dataDir $LiveOllamaBaseUrl
   } else {
     node tests/qualification-e2e.mjs $port $database $dataDir
   }
   Assert-LocalCommand
 }
 $snapshot38=$snapshot37.Replace('public.bluecode_schema_version(),','public.bluecode_schema_version(), (select md5(jsonb_agg(to_jsonb(a) order by a.id)::text) from public.ai_business_applications a),')
 $saved38=psql @pgArgs -d upgrade_test -Atc $snapshot38
 Assert-LocalCommand
 if ($saved38 -notmatch '^46\|' -or ($OwnershipOnly -and $saved38 -notmatch '^46\|[a-f0-9]{32}\|')) { throw 'Missing schema 38 fixtures' }
 $repeat38=psql @pgArgs -d upgrade_test -f supabase/upgrade_37_to_38.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat38 -join ' ') -notmatch 'Expected schema 37') { throw 'Expected schema 38 replay rejection' }
 $after38=psql @pgArgs -d upgrade_test -Atc $snapshot38
 Assert-LocalCommand
 if ($after38 -cne $saved38) { throw 'Schema 38 replay changed data' }
 'PASS schema 38 replay rejected (Expected schema 37), version, bindings, accounting and results unchanged'
 $repeat39=psql @pgArgs -d upgrade_test -f supabase/upgrade_38_to_39.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or ($repeat39 -join ' ') -notmatch 'Expected schema 38') {throw 'Expected schema 39 replay rejection'}
 $after39=psql @pgArgs -d upgrade_test -Atc $snapshot38
 Assert-LocalCommand
 if ($after39 -cne $saved38) {throw 'Schema 39 replay changed data'}
 'PASS schema 39 replay rejected and history unchanged'
 if ($RecoveryOnly -or $OwnershipOnly) { return }
 $repeat=psql @pgArgs -d upgrade_test -f supabase/upgrade_22_to_23.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$repeat" -notmatch 'Expected schema 22') { throw 'Incorrect migration precondition' }
 $again=psql @pgArgs -d upgrade_test -f supabase/upgrade_23_to_24.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$again" -notmatch 'Expected schema 23') {throw 'Discovery upgrade precondition'}
 $latestAgain=psql @pgArgs -d upgrade_test -f supabase/upgrade_24_to_25.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$latestAgain" -notmatch 'Expected schema 24') {throw 'Discovery limit upgrade precondition'}
 $mailRepeat=psql @pgArgs -d upgrade_test -f supabase/upgrade_27_to_28.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$mailRepeat" -notmatch 'Expected schema 27') {throw 'Repeat upgrade 28'}
 $mailRepeat=psql @pgArgs -d upgrade_test -f supabase/upgrade_28_to_29.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$mailRepeat" -notmatch 'Expected schema 28') {throw 'Repeat upgrade 29'}
 $mailRepeat=psql @pgArgs -d upgrade_test -f supabase/upgrade_29_to_30.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$mailRepeat" -notmatch 'Expected schema 29') {throw 'Repeat upgrade 30'}
 $mailRepeat=psql @pgArgs -d upgrade_test -f supabase/upgrade_30_to_31.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$mailRepeat" -notmatch 'Expected schema 30') {throw 'Repeat upgrade 31'}
 $mailRepeat=psql @pgArgs -d upgrade_test -f supabase/upgrade_31_to_32.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$mailRepeat" -notmatch 'Expected schema 31') {throw 'Repeat upgrade 32'}
 $oauthAgain=psql @pgArgs -d upgrade_test -f supabase/upgrade_25_to_26.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$oauthAgain" -notmatch 'Expected schema 25') {throw 'OAuth state upgrade precondition'}
 $mailboxAgain=psql @pgArgs -d upgrade_test -f supabase/upgrade_26_to_27.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$mailboxAgain" -notmatch 'Expected schema 26') {throw 'Mailbox upgrade precondition'}
 $recoveryAgain=psql @pgArgs -d upgrade_test -f supabase/upgrade_32_to_33.sql 2>&1
 if ($LASTEXITCODE -eq 0 -or "$recoveryAgain" -notmatch 'Expected schema 32') {throw 'Repeat upgrade 33'}
 'PASS repeated upgrade refused'
 if ($DiscoveryOnly) {return}

} finally {
 $env:PGPASSWORD=$savedPassword
 if ($started) {
   pg_ctl -D $dataDir -m fast -w stop
   Assert-LocalCommand
 }
 if ((Get-Item -LiteralPath $root).LinkType -or (Resolve-Path -LiteralPath $root).Path -ne (Join-Path $env:TEMP $name) -or (Test-Path -LiteralPath "$dataDir\postmaster.pid")) {throw 'Cleanup guard'}
 Remove-Item -LiteralPath $root -Recurse -Force
 "Temporary cluster directory remains: $(Test-Path -LiteralPath $root)"
}

git --no-pager diff --check
Assert-VerificationStep 'Git whitespace'
git --no-pager diff --stat
git status --short
# Keep baseline legacy failures visible and propagate the actual exit status.
if ($NodeChecks) { node --test tests/*.test.js } else { pnpm test }
exit $LASTEXITCODE
