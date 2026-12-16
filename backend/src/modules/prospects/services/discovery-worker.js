import {z} from 'zod';
import {country,filters} from '../../../infrastructure/providers/hunter/criteria.js';
export {filters};
import {normalizeDiscoveryCandidate,pageLimit} from './discovery-contract.js';
import {qualifyProspect} from '../../../ai/runtime/qualification.js';

const emailFormat=z.string().email();
const clean=x=>typeof x==='string'&&x.isWellFormed()&&!x.includes('\0')&&x.trim()?x.trim():null;
// Only order candidates when the evidence supports it. Never resolve ties by API order.
export function rankContacts(emails,roles){
 const byEmail=new Map();
 for(const e of emails){
   if(!e || typeof e !== 'object' || Array.isArray(e))continue;
   const email=clean(e.value)?.toLowerCase();
   const position=clean(e.position);
   const name=[clean(e.first_name),clean(e.last_name)].filter(Boolean).join(' ');
   if(e.type!=='personal'||!emailFormat.safeParse(email).success||!name||!position||!roles.some(role=>role.trim().toLowerCase()===position.toLowerCase()))continue;
   const confidence=Number.isInteger(e.confidence)&&e.confidence>=0&&e.confidence<=100?e.confidence:null;
   const candidate={name,email,position,confidence,first:clean(e.first_name),last:clean(e.last_name),
     department:clean(e.department),seniority:clean(e.seniority),verification:clean(e.verification?.status),linkedin:clean(e.linkedin)};
   if(byEmail.has(email)&&JSON.stringify(candidate)!==JSON.stringify(byEmail.get(email)))return {items:[],issue:'CONTACT_CONFLICT'};
   byEmail.set(email,candidate);
 }
 const remaining=[...byEmail.values()],items=[];
 const levels=['junior','senior','executive'];
 const dominates=(a,b)=>levels.includes(a.seniority)&&levels.includes(b.seniority)&&a.confidence!=null&&b.confidence!=null&&
   levels.indexOf(a.seniority)>=levels.indexOf(b.seniority)&&a.confidence>=b.confidence&&
   (a.seniority!==b.seniority||a.confidence>b.confidence);
 while(remaining.length&&items.length<3){
   const best=remaining.filter(b=>!remaining.some(a=>dominates(a,b)));
   if(best.length+items.length>3)return {items,issue:'RANKING_UNRESOLVED'};
   const primary=!items.length&&best.length===1;
   for(const candidate of best){
     items.push({...candidate,primary});
     remaining.splice(remaining.indexOf(candidate),1);
   }
 }
 return {items,issue:items.length&&!items[0].primary?'RANKING_UNRESOLVED':null};
}

export function hunterTransport({key,fetcher=fetch}){
 return async(task,criteria)=>{
   const discover=task.kind==='discover';
   const url=new URL('https://api.hunter.io/v2/'+task.kind);
   if(!discover)url.search=new URLSearchParams({domain:task.domain,type:'personal',...(task.controlled?{limit:String(task.limit)}:{})});
   return fetcher(url,{method:discover?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(15000),
     headers:{'X-API-Key':key,'Content-Type':'application/json'},
     body:discover?JSON.stringify({...criteria,limit:task.limit,...(task.offset?{offset:task.offset}:{})}):undefined});
 };
}
export async function receive(task,criteria,icp,send,pricing,paginate){
 const receipt={op:task.op,state:'uncertain'};
 const diag=task.controlled?(task.diagnostics??{}):null;
 const stop=issue=>{
   if(diag)receipt.issue=issue;
   return receipt;
 };
 let failure='DM_TRANSPORT';
 try{
   const response=await send(task,criteria);
   receipt.http=response.status;
   failure='DM_DECODE';
   const body=await response.json().catch(()=>{if(diag)diag.decodeFailed=true;return null;});
   failure='DM_HEADERS';
   const header=response.headers.get('X-Credits-Used');
   const raw=header??(task.controlled?null:body?.meta?.credits_used);
   const measured=(typeof raw==='number'||typeof raw==='string')&&/^\d+(\.\d+)?$/.test(String(raw))&&Number(raw)<=Number.MAX_SAFE_INTEGER;
   receipt.credits=measured?(task.controlled?String(raw):Number(raw)):null;
   receipt.unit=response.headers.get('X-Credits-Unit');
   if(diag){
     // v2 reports the quota pool, while BC07's domain_search_credit names the operation.
     // Only this tariff accepts either documented Domain Search pool. Never translate verification.
     const unit=receipt.unit;
     diag.pool=unit===null?'absent':['credit','search','verification'].includes(unit)?unit:'other';
     diag.measurement=header===null?'absent':measured?'numeric':'invalid';
     if(task.kind==='domain-search' && task.creditUnit==='domain_search_credit' && ['credit','search'].includes(unit))
       receipt.unit=task.creditUnit;
   }
   // Discover is documented free. Domain Search needs an actual measurement.
   const cost=task.kind==='discover'?0:measured?pricing?.actual?.(receipt.credits,receipt.unit):null;
   receipt.cost=Number.isFinite(cost)&&cost>=0?cost:null;
   if(!response.ok){
     const retry=response.headers.get('Retry-After');
     receipt.delay=Number.isFinite(Number(retry))?Number(retry):Math.max(0,(Date.parse(retry)-Date.now())/1000);
     if([400,401,403,422,429,451].includes(response.status))receipt.state='failed';
     return stop('DM_HTTP');
   }
   if(diag?.decodeFailed)return stop('DM_DECODE');
   failure='DM_NORMALIZATION';
   if(body?.errors?.length)return stop('DM_PROVIDER_ERROR');
   if(task.kind==='discover'){
     if(!Array.isArray(body?.data)||body.data.length>task.limit)return receipt;
     receipt.items=body.data.flatMap(raw=>{
       const company=normalizeDiscoveryCandidate(raw);
       if(!company)return [];
       const location=company.location;
       if(location&&country(location)===criteria.headquarters_location.include[0].country)company.location=icp.geography;
       return [{...company,description:clean(raw.description),company_type:clean(raw.company_type)}];
     });
     receipt.more=paginate&&body.data.length===task.limit&&Number.isSafeInteger(body.meta?.results)&&body.meta.results>task.offset+task.limit;
   }else{
     if(diag && (body?.error || (body?.errors!=null && !Array.isArray(body.errors))))return stop('DM_PROVIDER_ERROR');
     if(!Array.isArray(body?.data?.emails))return stop('DM_EMAILS_SHAPE');
     const {data,meta}=body;
     const n=data.emails.length;
     if(diag){
       diag.returned=n;
       diag.available=Number.isSafeInteger(meta?.results)?meta.results:null;
     }
     const empty=task.controlled && n===0 && meta?.results===0 && !meta.results_approximate;
     if(clean(data.domain)?.toLowerCase()!==task.domain && !(empty && data.domain===null))return stop('DM_DOMAIN');
     if(task.controlled){
       if(response.status!==200)return stop('DM_HTTP');
       if(n>10 || n>task.limit)return stop('DM_PAGE_SIZE');
       if(data.emails.some(e=>!emailFormat.safeParse(clean(e?.value)).success || !['personal','generic'].includes(e.type)))
         return stop('DM_CONTACT_SHAPE');
       if(meta!==undefined){
         if(!Number.isSafeInteger(meta?.results) || meta.results<n || (n===0 && !empty) ||
            (meta.results_approximate!==undefined && typeof meta.results_approximate!=='boolean'))return stop('DM_TOTAL');
         if((meta.offset!==undefined && meta.offset!==0) || (meta.limit!==undefined && meta.limit!==task.limit))
           return stop('DM_PAGE_RANGE');
         if(meta.params?.domain!==undefined && clean(meta.params.domain)?.toLowerCase()!==task.domain)
           return stop('DM_QUERY_DOMAIN');
       }
       receipt.returned=n;
       receipt.available=meta?.results??null;
       receipt.approximate=meta?.results_approximate??null;
       // Hunter v2: repeat queries can be free. Never infer one credit from a nonempty page.
       if(meta?.credits_used!==undefined && (header===null || String(meta.credits_used)!==header))return stop('DM_CREDIT_CONFLICT');
       if(receipt.unit!==null && receipt.unit!==task.creditUnit)return stop('DM_UNIT_MISMATCH');
       if(header!==null){
         if(!/^[01](?:\.0{1,8})?$/.test(header) || (empty && Number(header)!==0))return stop('DM_CREDIT_VALUE');
         receipt.billingSource='header';
       }else if(empty){
         receipt.credits='0';
         receipt.billingSource='empty';
       }else if(n>0){
         receipt.billingSource='unmetered';
       }else return stop('DM_EMPTY_UNVERIFIED');
       receipt.unit=receipt.unit??task.creditUnit;
     }
     const emails=task.controlled?body.data.emails.filter(e=>clean(e?.value)?.toLowerCase().endsWith('@'+task.domain)):body.data.emails;
     failure='DM_RANKING';
     if(diag){
       const personal=emails.filter(e=>e.type==='personal');
       diag.inDomain=emails.length;
       diag.personal=personal.length;
       diag.exactRoles=personal.filter(e=>icp.roles.some(r=>r.trim().toLowerCase()===clean(e.position)?.toLowerCase())).length;
     }
     Object.assign(receipt,rankContacts(emails,icp.roles));
     if(diag){
       const reasons={};
       for(const e of body.data.emails){
         const reason=!clean(e.value)?.toLowerCase().endsWith('@'+task.domain)?'DOMAIN_MISMATCH':
           e.type!=='personal'?'NOT_PERSONAL':
           ![clean(e.first_name),clean(e.last_name)].some(Boolean)?'MISSING_NAME':
           !clean(e.position)?'MISSING_ROLE':
           !icp.roles.some(r=>r.trim().toLowerCase()===clean(e.position).toLowerCase())?'ROLE_MISMATCH':null;
         if(reason)reasons[reason]=(reasons[reason]??0)+1;
       }
       diag.rejectionReasons=reasons;
     }
   }
   receipt.state='confirmed';
 }catch{ return stop(failure); }
 return receipt;
}

export async function processDiscovery({db,engine,send,pricing,paginate=false,control,mapIndustries=control?.mapIndustries}){
 async function rpc(name,args){
   const {data,error}=await db.rpc(name,args);
   if(error?.code==='P0045'&&args.action==='next'){
     await step('pause',{reason:'SERVICE_LIMIT_REACHED'});
     return null;
   }
   if(error)throw Error('DISCOVERY_RPC_FAILED');
   return data;
 }
 const j=await rpc('claim_discovery',{});
 if(!j)return false;
 const user={id:j.founder_id,startupId:j.startup_id};
 const icp=j.criteria_snapshot.icp;
 const step=(action,payload={})=>rpc('discovery_step',{sid:user.startupId,actor:user.id,jid:j.id,token:j.lease_token,action,payload});
 let lost=false;
 const heartbeat=setInterval(()=>step('renew').catch(()=>{lost=true;}),25000);
 try{
   let criteria;
   if(control&&!control.permits(j)){await step('pause',{reason:'LOCAL_APPROVAL_REQUIRED'});return true;}
   if(control?.loadMapping && j.status==='discovering' && j.last_error==='PROVIDER_REJECTED'){
     await step('pause',{reason:'PROVIDER_REJECTED'});return true;
   }
   const synthetic=j.request_key?.startsWith('test-recipient:');
   if(synthetic && j.status==='discovering'){
     await step('pause',{reason:'INVALID_TEST_JOB'});return true;
   }
   try{
     if(!synthetic)criteria=filters(icp,mapIndustries??await control?.loadMapping?.());
   }
   catch(error){
     await step('pause',{reason:error.guidance??'Hunter filters unavailable. Review the approved ICP before retrying.'});
     return true;
   }
   // A replacement lease can apply a confirmed fit without the old AI token.
   if(j.status==='qualifying')await rpc('recover_discovery_fit',{
     sid:user.startupId,actor:user.id,jid:j.id,token:j.lease_token
   });
   while(!lost){
     const task=await step('next',{dmBound:pricing?.maxInr??null});
     if(!task)break;
     if(task.kind==='fit'){
       await qualifyProspect({db,engine,user,icpId:j.icp_id,jobId:j.id,prospectId:task.pid,
         requestKey:j.lease_token+':'+task.pid});
     }else{
       if(lost)break;
       if(synthetic)throw Error('TEST_PROVIDER_DISPATCH_FORBIDDEN');
       // Cap both the outbound page and the receipt parser, even on an oversized response.
       const page=task.kind==='discover'?{...task,limit:pageLimit(j,Math.min(task.limit,control?.limit??task.limit))}:task;
       const receipt=await receive(page,criteria,icp,send,pricing,paginate&&(!control||control.allowPagination)&&pageLimit(j,25)===25);
       // Retry only a transport failure writing the receipt. The RPC fences
       // both operation and lease. A committed receipt cannot settle twice.
       try{await step('receipt',receipt);}
       catch(error){
         if(error.message==='DISCOVERY_RPC_FAILED'||lost)throw error;
         await step('receipt',receipt);
       }
       if(receipt.state!=='confirmed')break;
     }
   }
   return true;
 }finally{clearInterval(heartbeat);}
}
