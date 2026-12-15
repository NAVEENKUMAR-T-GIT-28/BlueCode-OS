// Disposable provisioning only; no application or provider startup.
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {preflight} from '../../next-frontend/scripts/restricted-preflight.mjs';
const secret=()=>randomBytes(32).toString('hex');
const idPattern=/^[a-f0-9]{64}$/;
export function docker(args,{input,env={}}={}){
 const clean={};for(const k of ['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','HOME','USERPROFILE','APPDATA','LOCALAPPDATA'])if(process.env[k])clean[k]=process.env[k];
 try{return execFileSync('docker',args,{input,env:{...clean,...env},encoding:'utf8',timeout:120000,stdio:['pipe','pipe','pipe']}).trim();}catch(error){throw Error('Docker '+(args[0]==='--context'?args[2]:args[0])+' failed ('+(Number.isInteger(error.status)?error.status:error.code==='ETIMEDOUT'?'timeout':'spawn error')+')');}
}
export async function provision({run=docker,probe,wait=()=>new Promise(r=>setTimeout(r,500)),load=name=>readFileSync(new URL('../supabase/'+name,import.meta.url),'utf8')}={}){
 const {images}=await preflight({docker:run,probe});
 const owner=secret(),name='bc-restricted-'+owner.slice(0,20),label='bluecode.restricted.owner='+owner;
 let stage='network creation';const resources=[];const call=(args,opts)=>run(['--context','desktop-linux',...args],opts);
 function record(kind,id){if(!idPattern.test(id))throw Error('Invalid Docker resource ID');resources.push({kind,id});return id;}
 function cleanup(){const failures=[];for(const {kind,id} of [...resources].reverse()){
  try{const actual=call([kind,'inspect','--format',kind==='container'?'{{index .Config.Labels "bluecode.restricted.owner"}}':'{{index .Labels "bluecode.restricted.owner"}}',id]);if(actual!==owner)throw Error('Ownership mismatch');call(kind==='container'?['container','rm','-f','-v',id]:['network','rm',id]);resources.splice(resources.findIndex(r=>r.id===id),1);}catch{failures.push(id);}
 }if(failures.length)throw Error('Cleanup incomplete: '+failures.join(','));}
 try{
  // Network inspect uses Labels; container inspect uses Config.Labels (see cleanup below).
  const network=record('network',call(['network','create','--internal','--label',label,name]));
  stage='PostgreSQL creation';const pg=record('container',call(['run','-d','--pull=never','--name',name+'-pg','--label',label,'--network',network,'--network-alias','db','-e','POSTGRES_PASSWORD','-e','POSTGRES_DB=founder',images['postgres:17']],{env:{POSTGRES_PASSWORD:secret()}}));
  stage='PostgreSQL readiness';let ready=false;for(let i=0;i<60;i++){try{call(['exec',pg,'pg_isready','-h','127.0.0.1','-U','postgres','-d','founder']);ready=true;break;}catch{await wait();}}if(!ready)throw Error('PostgreSQL readiness timeout');
  const sql=input=>call(['exec','-i',pg,'psql','-X','-qAt','-U','postgres','-d','founder','-v','ON_ERROR_STOP=1'],{input});
  const pass=secret(),restSecret=secret();
  stage='database roles';sql(`create role anon; create role authenticated; create role service_role bypassrls; create role founder_rest login noinherit password '${pass}'; grant service_role to founder_rest; create schema extensions; create extension pgcrypto schema extensions; grant usage on schema extensions to service_role;`);
  for(const file of ['01_schema.sql','02_seed.sql']){stage=file;sql(load(file));}
  stage='schema and catalog checks';
  if(sql('select public.bluecode_schema_version();')!=='46')throw Error('Schema mismatch');
  const catalog=sql(`select count(*) from public.plans having jsonb_object_agg(code,jsonb_build_array(
   price_inr,max_users,max_icps,max_prospects,max_qualified_leads,max_dm_searches,max_initial_emails,
   max_first_follow_ups,max_second_follow_ups,max_emails,api_cost_cap_inr,duration_days))=
   '{"trial":[0,1,3,400,200,200,200,200,200,600,2000,15],"starter":[5000,1,1,200,100,100,100,100,100,300,1000,null],
     "growth":[10000,1,3,400,200,200,200,200,200,600,2000,null],"pro":[15000,1,10,800,400,400,400,400,400,1200,5000,null]}'::jsonb;`);
  if(catalog!=='4')throw Error('Catalog mismatch');
  // Docker Desktop does not publish ports on an internal-only network.
  stage='REST ingress creation';
  const ingress=record('network',call(['network','create','--driver','bridge','--label',label,name+'-ingress']));
  stage='PostgREST creation';const rest=record('container',call(['create','--pull=never','--name',name+'-rest','--label',label,'--network',ingress,'-p','127.0.0.1:54042:3000','-e','PGRST_DB_URI','-e','PGRST_JWT_SECRET','-e','PGRST_DB_SCHEMAS=public','-e','PGRST_SERVER_HOST=0.0.0.0','-e','PGRST_SERVER_PORT=3000',images['postgrest/postgrest:v12.2.12']],{env:{PGRST_DB_URI:`postgres://founder_rest:${pass}@db/founder`,PGRST_JWT_SECRET:restSecret}}));
  stage='REST internal attachment';
  call(['network','connect',network,rest]);
  stage='REST start';
  call(['start',rest]);
  stage='REST loopback publication';
  if(call(['port',rest,'3000/tcp'])!=='127.0.0.1:54042')throw Error('Invalid REST ingress');
  return {pg,rest,network,ingress,restSecret,cleanup};
 }catch(error){try{cleanup();}catch(cleanupError){throw new Error(cleanupError.message);}throw Error(stage+': '+(error.message==='Schema mismatch'||error.message==='Catalog mismatch'||error.message==='PostgreSQL readiness timeout'?error.message:'operation failed'));}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const db=await provision();try{console.log('Disposable schema 46 provisioned; no API started.');}finally{db.cleanup();}console.log('Owned resources removed.');}catch{console.error('Provisioning or cleanup failed; inspect restricted Docker resources.');process.exitCode=1;}
}
