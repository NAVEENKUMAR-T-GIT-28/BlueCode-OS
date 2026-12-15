// Bounded infrastructure smoke test. No browser, seed user, or provider startup.
import {spawn} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {provision,docker} from './restricted-db.mjs';
export function childEnv(source,key){
 if(!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid disposable secret');
 const env={};for(const k of ['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','HOME','USERPROFILE'])if(source[k])env[k]=source[k];
 return {...env,BC_RESTRICTED_CHILD:'1',BC_RESTRICTED_REST_SECRET:key};
}
function token(key){const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');const body=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role:'service_role'});return body+'.'+createHmac('sha256',key).update(body).digest('base64url');}
async function poll(check,signal,stage){for(let i=0;i<60;i++){signal?.throwIfAborted();try{if(await check())return;}catch{}await delay(500,undefined,{signal});}throw Error(stage+' readiness timeout');}
const request=(url,init={})=>fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(2000)});
// Report only bounded status metadata; never print response bodies or credentials.
export async function restReady(db,signal,{send=request,run=docker,pause=delay,attempts=60}={}){
 let last='no response';
 for(let i=0;i<attempts;i++){
  signal?.throwIfAborted();
  try{
   const r=await send('http://127.0.0.1:54042/rpc/bluecode_schema_version',{method:'POST',headers:{Authorization:'Bearer '+token(db.restSecret),'Content-Type':'application/json'},body:'{}'});
   last='HTTP '+r.status;
   const body=await r.json().catch(()=>null);
   if(r.ok&&body===46)return;
   if(r.ok)last+=' unexpected schema response';
   else if(typeof body?.code==='string'&&/^(?:PGRST[0-9]{3}|[0-9A-Z]{5})$/.test(body.code))last+=' code '+body.code;
  }catch(error){const code=error.cause?.code??error.code;last=['ECONNREFUSED','ECONNRESET','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(code)?code:'transport failure';}
  await pause(500,undefined,{signal});
 }
 let state='unknown';
 try{if(/^[a-f0-9]{64}$/.test(db.rest)){const value=run(['--context','desktop-linux','container','inspect','--format','{{.State.Status}} {{.State.ExitCode}}',db.rest]);if(/^(created|running|exited|dead|restarting|paused) [0-9]+$/.test(value))state=value;}}catch{}
 throw Error('PostgREST readiness timeout: '+last+'; container '+state);
}
function start(db){const child=spawn(process.execPath,[fileURLToPath(new URL('./restricted-api.mjs',import.meta.url))],{cwd:fileURLToPath(new URL('../',import.meta.url)),env:childEnv(process.env,db.restSecret),stdio:'ignore',windowsHide:true});let exited=false;const done=new Promise(resolve=>{child.once('exit',()=>{exited=true;resolve();});child.once('error',()=>{exited=true;resolve();});});return {alive:()=>!exited,async stop(){if(!exited)child.kill();await Promise.race([done,delay(5000)]);if(!exited){child.kill('SIGKILL');await Promise.race([done,delay(5000)]);}if(!exited)throw Error('API child did not exit');}};}
export async function verify(child,signal){await poll(async()=>{if(!child.alive())return false;const r=await request('http://127.0.0.1:4000/api/ready');return r.ok&&(await r.json()).dependencies?.plans==='verified';},signal,'Express API');const base='http://127.0.0.1:4000/api/';
 const origin='http://127.0.0.1:5172';
 const health=await request(base+'health',{headers:{Origin:origin}});
 if(!health.ok||(await health.json()).status!=='ok'||health.headers.get('access-control-allow-origin')!==origin||health.headers.get('access-control-allow-credentials')!=='true')throw Error('Health or CORS mismatch');
 if((await request(base+'health',{headers:{Origin:'http://127.0.0.1:5173'}})).status!==403)throw Error('Unexpected origin accepted');
 for(const [path,method,status] of [['auth/login','POST',403],['auth/me','GET',401],['auth/register','POST',403],['prospects/discover','POST',403],['mail/auth/callback','GET',403]]){signal?.throwIfAborted();const r=await request('http://127.0.0.1:4000/api/'+path,{method,headers:{Origin:'http://127.0.0.1:5172'}});if(r.status!==status)throw Error('Unexpected restricted response: '+path);}}
export async function smoke({allocate=provision,ready=restReady,launch=start,check=verify,signal}={}){let db,child;try{signal?.throwIfAborted();db=await allocate();signal?.throwIfAborted();await ready(db,signal);child=launch(db);await check(child,signal,db);signal?.throwIfAborted();}finally{try{if(child)await child.stop();}finally{if(db)db.cleanup();}}}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const controller=new AbortController();for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>controller.abort());try{await smoke({signal:controller.signal});console.log('PASS: restricted API readiness, denial checks and owned cleanup');}catch(error){console.error('Restricted smoke failed:',error.message);process.exitCode=1;}}
