import {readFileSync} from 'node:fs';
import {parse} from 'dotenv';
import {HttpError} from '../src/core/errors/HttpError.js';
import {loadIndustries} from '../src/infrastructure/providers/hunter/industries.js';

const allowed = /^(?:HUNTER_API_KEY|HUNTER_DM_CREDIT_UNIT|HUNTER_DM_INR_PER_CREDIT|HUNTER_DM_MAX_INR|HUNTER_DM_PRICING_APPROVED|Hunter_Lock_Key|AI_PROVIDER|OLLAMA_MODEL|AI_OBSERVABILITY|LANGFUSE_HOST|LANGFUSE_PUBLIC_KEY|LANGFUSE_SECRET_KEY|GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|EMAIL_PROVIDER|TOKEN_ENCRYPTION_KEY|GMAIL_VERIFIED_ZERO_COST_CLIENT_ID)$/;
export function settings(source) {
  const config = {};
  for (const line of source.split(/\r?\n/)) {
    if (allowed.test(line.split('=',1)[0].trim())) Object.assign(config,parse(line));
  }
  return config;
}
export function gmailCallback(env) {
  if(env.BC_HOSTED_RC!=='1')return 'http://127.0.0.1:5173/oauth/gmail/callback';
  if(env.BC_HOSTED_GMAIL_CONNECT!=='1'||env.BC_HUNTER_10!=='0'||env.BC_TEST_RECIPIENT||
     env.CORS_ORIGINS!=='http://127.0.0.1:5173')return null;
  return 'http://127.0.0.1:5173/oauth/gmail/callback';
}
export async function configure(env) {
  let config={};
  try { config=settings(readFileSync(new URL('../.env',import.meta.url),'utf8')); }
  catch(error) { if(error.code!=='ENOENT') throw Error('Cannot read backend provider settings'); }
  const status={hunter:'locked',gmail:'disabled',delivery:'blocked',ollama:'disabled',langfuse:'disabled',missing:[]};
  const requireKeys=(...keys)=>{
    const missing=keys.filter(k=>!config[k]?.trim());
    status.missing.push(...missing);
    return !missing.length;
  };
  if(config.AI_PROVIDER==='ollama' && requireKeys('OLLAMA_MODEL')){
    try {
      const models=await fetch('http://127.0.0.1:11400/api/tags',{redirect:'error',signal:AbortSignal.timeout(4000)});
      if(!models.ok || !(await models.json()).models.some(m=>m.name===config.OLLAMA_MODEL))throw Error();
      env.AI_PROVIDER='ollama';
      env.OLLAMA_MODEL=config.OLLAMA_MODEL;
      status.ollama='available';
    } catch { status.ollama='model unavailable on 11400'; }
  }
  if(config.AI_OBSERVABILITY==='langfuse' && requireKeys('LANGFUSE_HOST','LANGFUSE_PUBLIC_KEY','LANGFUSE_SECRET_KEY')
      && /^http:\/\/(?:localhost|127\.0\.0\.1):3000\/?$/.test(config.LANGFUSE_HOST)
      && config.LANGFUSE_PUBLIC_KEY.startsWith('pk-lf-') && config.LANGFUSE_SECRET_KEY.startsWith('sk-lf-')){
    Object.assign(env,{AI_OBSERVABILITY:'langfuse',LANGFUSE_HOST:'http://127.0.0.1:3000',
      LANGFUSE_PUBLIC_KEY:config.LANGFUSE_PUBLIC_KEY,LANGFUSE_SECRET_KEY:config.LANGFUSE_SECRET_KEY});
    status.langfuse='configured';
  }
  const callback=gmailCallback(env);
  if(callback && config.EMAIL_PROVIDER==='GMAIL_API' && requireKeys('GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','TOKEN_ENCRYPTION_KEY')
     && /^[a-f0-9]{64}$/i.test(config.TOKEN_ENCRYPTION_KEY)){
    Object.assign(env,{EMAIL_PROVIDER:'GMAIL_API',GOOGLE_REDIRECT_URI:callback,GOOGLE_CLIENT_ID:config.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET:config.GOOGLE_CLIENT_SECRET,TOKEN_ENCRYPTION_KEY:config.TOKEN_ENCRYPTION_KEY,
      FOLLOWUP_ENABLED:env.BC_HOSTED_RC==='1'?'false':'true',FOLLOWUP_MODE:'production'});
    status.gmail='OAuth configured';
    if(env.BC_TEST_RECIPIENT && config.GMAIL_VERIFIED_ZERO_COST_CLIENT_ID===config.GOOGLE_CLIENT_ID){
      env.GMAIL_VERIFIED_ZERO_COST_CLIENT_ID=config.GMAIL_VERIFIED_ZERO_COST_CLIENT_ID;
      status.delivery='test recipient only';
    }
  }
  const domainSearch=controlledHunter(env,config,status);
  let discovery;
  if(env.BC_HUNTER_10==='1' && requireKeys('HUNTER_API_KEY','Hunter_Lock_Key')
     && config.Hunter_Lock_Key.toLowerCase()==='false' && !/^\.+$/.test(config.HUNTER_API_KEY) && env.AI_PROVIDER==='ollama'){
    try {
      discovery=oneSearch(await loadIndustries(),status);
      env.HUNTER_API_KEY=config.HUNTER_API_KEY;
      env.Hunter_Lock_Key='false';
      status.searchLimit=discovery.limit;
      status.hunter='ready';
    } catch { status.hunter='industry catalog unavailable'; }
  }
  return {status,discovery,domainSearch};
}

// A separate RC permission. No credentials, tariffs or dispatch tickets enter readiness.
export function controlledHunter(env,config,status){
  if(env.BC_HUNTER_DM!=='1')return;
  if(env.BC_HOSTED_RC!=='1'||env.BC_HUNTER_10!=='0'||env.BC_HOSTED_GMAIL_CONNECT==='1'||env.BC_TEST_RECIPIENT)
    throw Error('Incompatible Domain Search permissions');
  const domain='podiumsys.com',limit=10;
  const policy=domainPricing(config,status);
  if(!policy)return;
  status.domainSearch='ready';
  status.dmDomain=domain;
  let armed=false,used=false;
  return {domain,limit,key:config.HUNTER_API_KEY,policy,
    arm(){if(used||armed)throw Error('Grant spent');armed=true;},
    authorize(url,method){
      if(!armed||used||method!=='GET'||url.href!=='https://api.hunter.io/v2/domain-search?domain='+domain+'&type=personal&limit=10')return false;
      used=true;status.domainSearch='used';return true;
    }};
}

// This grant is bound to one explicit POST and its retries, never the next job in the queue.
export function oneSearch(mapIndustries,status) {
  let identity, revision, dispatched=false;
  const key=(workspace,founder,profile,request)=>[workspace,founder,profile,request].join(':');
  return {
    mapIndustries,
    ready:()=>Boolean(identity),
    async submit(user,request,submit) {
      const target=key(user.startupId,user.id,request.icpId,request.idempotencyKey);
      if(!request.revision || request.requestedCount!==25 || (identity && identity!==target))
        throw new HttpError(423,'Only one local Hunter search of up to 10 companies is authorized.');
      const first=!identity;
      if(!first && request.revision!==revision)throw new HttpError(409,'Refresh the approved ICP before searching.');
      if(first){
        revision=request.revision;
        identity=target;
        status.hunter='reserved';
      }
      try { return await submit(); }
      catch(error) {
        // Only release on a definitive rejection. A lost acknowledgement retains the request UUID.
        if(first && !dispatched && error instanceof HttpError && error.status<500){
          identity=undefined;
          status.hunter='ready';
        }
        throw error;
      }
    },
    permits(job) {
      return identity && identity===key(job.startup_id,job.founder_id,job.icp_id,job.request_key)
        && revision===job.criteria_snapshot?.icp?.approved_at
        && (job.status!=='discovering' || (!dispatched && job.page_offset===0));
    },
    limit:10,
    authorize(url,method,body) {
      if(!identity || dispatched || method!=='POST' || url.href!=='https://api.hunter.io/v2/discover')return false;
      const data=JSON.parse(body);
      if(!Number.isInteger(data.limit)||data.limit<1||data.limit>10||'offset' in data)return false;
      dispatched=true;
      status.hunter='used';
      return true;
    }
  };
}

export function permitted(url,method,body,env,discovery) {
  if(url.username||url.password||url.hash)return false;
  if(env.AI_OBSERVABILITY==='langfuse' && method==='POST' && url.href==='http://127.0.0.1:3000/api/public/otel/v1/traces')return true;
  if(url.origin==='https://api.hunter.io')return !!discovery?.authorize(url,method,body);
  if(!env.GOOGLE_REDIRECT_URI)return false;
  if(url.origin==='https://oauth2.googleapis.com')return method==='POST'&&!url.search&&['/token','/revoke'].includes(url.pathname);
  if(url.origin!=='https://gmail.googleapis.com')return false;
  if(method==='GET')return /^\/gmail\/v1\/users\/me\/(?:profile|threads\/[\w-]+|messages(?:\/[\w-]+)?)$/.test(url.pathname);
  if(env.BC_HOSTED_RC==='1'||method!=='POST'||url.pathname!=='/gmail/v1/users/me/messages/send'||url.search||!env.BC_TEST_RECIPIENT||
    !env.GOOGLE_CLIENT_ID||env.GMAIL_VERIFIED_ZERO_COST_CLIENT_ID!==env.GOOGLE_CLIENT_ID)return false;
  const headers=Buffer.from(JSON.parse(body).raw,'base64url').toString().split('\r\n\r\n')[0].split(/\r?\n/);
  const recipients=headers.filter(h=>/^(?:resent-)?(?:to|cc|bcc)\s*:/i.test(h));
  return !headers.some(h=>/^\s/.test(h))&&recipients.length===1&&recipients[0]==='To: '+env.BC_TEST_RECIPIENT;
}

export function domainPricing(config,status){
  const {HUNTER_DM_CREDIT_UNIT:unit,HUNTER_DM_INR_PER_CREDIT:rate,HUNTER_DM_MAX_INR:maxInr}=config;
  status.domainSearch='pricing_locked';
  if(config.HUNTER_DM_PRICING_APPROVED!=='true'||!unit||!/^[A-Za-z0-9_.-]{1,48}$/.test(unit)
    ||!/^[0-9]{1,8}(\.[0-9]{1,8})?$/.test(rate)||!(Number(rate)>0)
    ||!/^[0-9]{1,8}(\.[0-9]{1,2})?$/.test(maxInr)||Number(maxInr)<Number(rate))return;
  if(config.Hunter_Lock_Key?.toLowerCase()!=='false'||!config.HUNTER_API_KEY?.trim()||/^\.+$/.test(config.HUNTER_API_KEY)){
    status.domainSearch='locked';return;
  }
  return {unit,rate,maxInr};
}
