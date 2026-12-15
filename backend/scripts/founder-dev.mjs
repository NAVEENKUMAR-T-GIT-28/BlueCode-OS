// Local launcher only. Keep the normal Express application and Supabase client.
import jwt from 'jsonwebtoken';
import {readFileSync} from 'node:fs';
import {parse} from 'dotenv';
import {configure,permitted} from './founder-providers.mjs';
const env = process.env;
const hosted=env.BC_HOSTED_RC==='1';
let database = 'http://127.0.0.1:54042';
if (env.NODE_ENV !== 'development' || env.HOST !== '127.0.0.1' ||
    env.DOTENV_CONFIG_PATH !== 'NUL' || (!hosted && !env.BC_DEV_REST_SECRET) ||
    !['disabled', 'ollama'].includes(env.AI_PROVIDER)) throw Error('Use Start-BlueCode-Dev.ps1');
if(env.PORT!=='4000'||env.CORS_ORIGINS!=='http://127.0.0.1:5173')throw Error('Expected Founder 5173 and API 4000');
if(hosted){
  if(env.BC_LIVE_PROVIDERS!=='1'||
     !['0','1'].includes(env.BC_HUNTER_10)||env.BC_TEST_RECIPIENT) throw Error('Invalid hosted RC settings');
  const config=parse(readFileSync(new URL('../.env',import.meta.url)));
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(config.SUPABASE_URL)||!config.SUPABASE_SERVICE_ROLE_KEY)
    throw Error('Hosted project settings unavailable');
  database=new URL(config.SUPABASE_URL).origin;
  env.SUPABASE_SERVICE_ROLE_KEY=config.SUPABASE_SERVICE_ROLE_KEY;
} else {
  env.SUPABASE_SERVICE_ROLE_KEY = jwt.sign({role:'service_role'}, env.BC_DEV_REST_SECRET, {algorithm:'HS256'});
}
env.SUPABASE_URL = database;
delete env.BC_DEV_REST_SECRET;

// Standalone PostgREST has no Supabase gateway prefix. Never forward service
// credentials to a redirect, an external service or the optional Ollama port.
const live=env.BC_LIVE_PROVIDERS==='1';
const providers=live ? await configure(env) : null;
const request = globalThis.fetch;
globalThis.fetch = (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === database && url.pathname.startsWith('/rest/v1/')) {
    if(hosted) return request(input,{...init,redirect:'error'});
    url.pathname = url.pathname.slice('/rest/v1'.length);
    return request(url, {...init, redirect:'error'});
  }
  if (env.AI_PROVIDER === 'ollama' && url.origin === 'http://127.0.0.1:11400' &&
      url.pathname === '/api/generate' && !url.username && !url.password && !url.search && init.method==='POST') return request(input, {...init, redirect:'error'});
  if(live && providers.domainSearch?.authorize(url,init.method??'GET'))
    return request(input,{...init,redirect:'error'});
  if(live && permitted(url,init.method??'GET',init.body,env,providers.discovery))
    return request(input,{...init,redirect:'error'});
  throw Error('External request disabled in isolated Founder development');
};
if(hosted){
  const {db}=await import('../src/infrastructure/database/supabase.js');
  const {checkReadiness}=await import('../src/core/readiness.js');
  try { await checkReadiness(db); }
  catch(error) {
    console.error('Hosted RC startup blocked. Check schema 46 and plans.',error.code);
    process.exitCode=1;
  }
}
if(!process.exitCode) await start();
async function start(){
  const {app}=await import('../src/server.js');
  if(!live)return;
  app.locals.founderProviders=providers;
  const failed=()=>{console.error('Local worker stopped. Restart and check readiness.');process.exit(1);};
  if(providers.discovery){
    const {runDiscoveryWorker}=await import('./discovery-worker.js');
    runDiscoveryWorker(providers.discovery).catch(failed);
  }
  if(env.FOLLOWUP_ENABLED==='true')import('./email-worker.js').catch(failed);
}
