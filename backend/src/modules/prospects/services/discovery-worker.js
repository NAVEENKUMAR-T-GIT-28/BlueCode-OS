import {normalizeDiscoveryCandidate} from './discovery-contract.js';
import {qualifyProspect} from '../../../ai/runtime/qualification.js';

const clean=x=>typeof x==='string'&&x.trim()?x.trim():null;
const sizes=['1-10','11-50','51-200','201-500','501-1000','1001-5000','5001-10000','10001+'];
const types=['educational','educational institution','government agency','non profit','partnership','privately held','public company','self employed','self owned','sole proprietorship'];
const names=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
function country(label){
 for(let i=0;i<676;i++){
   const code=String.fromCharCode(65+Math.floor(i/26),65+i%26);
   const name=names.of(code);
   if(name && [code,name].some(s=>s.toLowerCase()===label.trim().toLowerCase()))return code;
 }
}
export function filters(icp){
 const code=country(icp.geography);
 const type=clean(icp.target_company_types)?.toLowerCase();
 if(!code||!sizes.includes(icp.company_size)||!icp.industries?.length||
   (type&&!types.includes(type))||clean(icp.exclusions))throw Error('UNMAPPED_CRITERIA');
 return {industry:{include:icp.industries},headquarters_location:{include:[{country:code}]},
   headcount:[icp.company_size],...(type?{company_type:{include:[type]}}:{})};
}

// Only order candidates when the evidence supports it. Never resolve ties by API order.
export function rankContacts(emails,roles){
 const byEmail=new Map();
 for(const e of emails){
   const email=clean(e.value)?.toLowerCase();
   const position=clean(e.position);
   const name=[clean(e.first_name),clean(e.last_name)].filter(Boolean).join(' ');
   if(e.type!=='personal'||!email||!name||!position||!roles.some(role=>role.trim().toLowerCase()===position.toLowerCase()))continue;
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
   if(!discover)url.search=new URLSearchParams({domain:task.domain,type:'personal'});
   return fetcher(url,{method:discover?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(15000),
     headers:{'X-API-Key':key,'Content-Type':'application/json'},
     body:discover?JSON.stringify({...criteria,limit:task.limit,...(task.offset?{offset:task.offset}:{})}):undefined});
 };
}
async function receive(task,criteria,icp,send,pricing,paginate){
 const receipt={op:task.op,state:'uncertain'};
 try{
   const response=await send(task,criteria);
   receipt.http=response.status;
   const body=await response.json().catch(()=>null);
   const raw=response.headers.get('X-Credits-Used')??body?.meta?.credits_used;
   receipt.credits=raw!=null&&/^\d+(\.\d+)?$/.test(String(raw))?Number(raw):null;
   receipt.unit=response.headers.get('X-Credits-Unit');
   receipt.cost=task.kind==='discover'?0:pricing?.actual(receipt.credits,receipt.unit)??null;
   if(!response.ok){
     const retry=response.headers.get('Retry-After');
     receipt.delay=Number.isFinite(Number(retry))?Number(retry):Math.max(0,(Date.parse(retry)-Date.now())/1000);
     if([400,401,403,422,429,451].includes(response.status))receipt.state='failed';
     return receipt;
   }
   if(task.kind==='discover'){
     if(!Array.isArray(body?.data)||body.data.length>task.limit)return receipt;
     receipt.items=body.data.flatMap(raw=>{
       const company=normalizeDiscoveryCandidate(raw);
       if(!company)return [];
       const location=company.location;
       if(location&&country(location)===criteria.headquarters_location.include[0].country)company.location=icp.geography;
       return [{...company,description:clean(raw.description),company_type:clean(raw.company_type)}];
     });
     receipt.more=paginate&&body.data.length===task.limit&&body.meta?.results>task.offset+task.limit;
   }else{
     if(!Array.isArray(body?.data?.emails)||body.data.domain?.toLowerCase()!==task.domain)return receipt;
     Object.assign(receipt,rankContacts(body.data.emails,icp.roles));
   }
   receipt.state='confirmed';
 }catch{ /* Response or transport ambiguity must retain the reservation. */ }
 return receipt;
}

export async function processDiscovery({db,engine,send,pricing,paginate=false}){
 async function rpc(name,args){
   const {data,error}=await db.rpc(name,args);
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
   try{criteria=filters(icp);}catch{await step('pause',{reason:'UNMAPPED_CRITERIA'});return true;}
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
       const receipt=await receive(task,criteria,icp,send,pricing,paginate);
       await step('receipt',receipt);
       if(receipt.state!=='confirmed')break;
     }
   }
   return true;
 }finally{clearInterval(heartbeat);}
}
