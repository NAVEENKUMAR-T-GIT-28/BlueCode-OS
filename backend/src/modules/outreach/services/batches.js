import {z} from 'zod';
import {draftEngine,generationRequest} from '../../../ai/runtime/outreach.js';
import {parse,HttpError} from '../../../shared/helpers.js';

const conflict=()=>new HttpError(409,'Review the selected lead, contact and current draft revision.');
const retry=()=>new HttpError(503,'Draft status is unconfirmed. Retry the same request to check its status.');
const regenerate=z.object({outreachId:z.string().uuid(),revisionId:z.string().uuid(),requestId:z.string().uuid()}).strict();

export function generateBatch(db,user,input,adapters={}){
 const {requestKey,selections,...settings}=parse(generationRequest,input);
 return generate(db,user,requestKey,selections,settings,adapters);
}

export async function regenerateInitial(db,user,input,adapters={}){
 const {requestId,...selection}=parse(regenerate,input);
 const {items:[item]}=await generate(db,user,requestId,selection,{},adapters);
 if(item.status==='draft')return item;
 if(item.status==='pending')throw retry();
 if(item.status==='generation_failed')throw new HttpError(409,'Regeneration failed. The original revision is unchanged.',undefined,'DRAFT_GENERATION_FAILED');
 throw conflict();
}

async function generate(db,user,requestId,selection,settings,adapters){
 const identity={sid:user.startupId,actor:user.id};
 const initial=Array.isArray(selection);
 const request={...identity,request_id:requestId,selection,generation_settings:settings,
   development:['test','development'].includes(process.env.NODE_ENV??'development')};
 async function load(plans=null){
   let response;
   try{response=await db.rpc('outreach_generation',{...request,plans});}
   catch{throw retry();}
   if(response?.error?.code?.startsWith('P')||['23514','22023','42501'].includes(response?.error?.code))throw conflict();
   const data=response?.data;
   if(response?.error||data?.items?.length!==(initial?selection.length:1))throw retry();
   return data;
 }
 function engine(input){
   if(!z.string().email().safeParse(input?.recipient).success)throw conflict();
   return draftEngine(db,input.context,adapters);
 }
 let batch=await load();
 if(!batch.registered){
   const plans=batch.items.map(({input})=>({input,...engine(input).describe()}));
   batch=await load(plans);
   if(!batch.registered)throw retry();
 }
 for(const item of batch.items){
   // Pending/uncertain dispatches remain held. A pre-dispatch claim can
   // only be reclaimed through the existing B1 fencing protocol.
   if(!['generate','recover'].includes(item.status))continue;
   try{
     let executionId=item.executionId;
     if(item.status==='generate'){
       const input=item.input.context;
       const result=await engine(item.input).execute({workflowId:'outreach.generate',input,user,
         operationKey:item.operationKey,application:{kind:initial?'initial':'regenerate',target:item.target,settings:input.settings}});
       executionId=result.executionId;
     }
     if(!executionId)throw retry();
     // Only an explicit repeat of this exact request may recover after renewal.
     const saved=await db.rpc('apply_outreach_application',{...identity,application_id:item.applicationId,
       execution_id:executionId,...(item.recoveryPeriod?{recovery_period:item.recoveryPeriod}:{})});
     if(saved?.error||!saved?.data?.revisionId)throw retry();
   }catch{
     // Neither a lost commit acknowledgement nor a duplicate claim is proof
     // of failure. Only the durable state below may report a terminal failure.
   }
 }
 const current=await load();
 if(!current.registered||current.batchId!==batch.batchId)throw retry();
 const items=current.items.map(item=>{
   if(item.status==='draft'&&item.id&&item.revisionId)return {id:item.id,revisionId:item.revisionId,status:'draft'};
   const status=['generation_failed','blocked'].includes(item.status)?item.status:'pending';
   return {evaluationId:item.evaluationId,status};
 });
 const status=items.every(x=>x.status==='draft')?'completed':items.some(x=>x.status==='pending')?'generating':
   items.some(x=>x.status==='draft')?'partial':'failed';
 return {batchId:current.batchId,status,items};
}
