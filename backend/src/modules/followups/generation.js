
// The database owns the source and durable intent. A repeated request reads
// the committed effect before constructing any provider adapter.
export async function runFollowupGeneration(db,user,target,{engineFactory,HttpError,adapters={}}) {
 const identity={sid:user.startupId,actor:user.id};
 const request={...identity,seq:target.sequenceId,stage_no:target.stage,revision_id:target.revisionId,
   request_id:target.requestId,development:['test','development'].includes(process.env.NODE_ENV??'development')};
 const retry=()=>new HttpError(503,'Follow-up status is unconfirmed. Retry the same request.');
 async function load(plan=null){
   let response;
   try{response=await db.rpc('followup_generation',{...request,plan});}catch{throw retry();}
   if(response?.error?.code==='P5038')throw new HttpError(409,'Follow-up changed. Refresh before generating.',undefined,'FOLLOWUP_INVALIDATED');
   if(response?.error && ['P0001','22023','23514','42501'].includes(response.error.code))throw new HttpError(409,'Check the current follow-up and allowance.');
   if(response?.error||!response?.data?.status)throw retry();
   return response.data;
 }
 let item=await load();
 if(item.status==='generate'&&!item.applicationId){
   const engine=engineFactory(db,item.input,adapters);
   item=await load({input:item.input,...engine.describe()});
 }
 if(['generate','recover'].includes(item.status)){
   try{
     let executionId=item.executionId;
     if(item.status==='generate'){
       if(!item.applicationId)throw retry();
       const result=await engineFactory(db,item.input,adapters).execute({workflowId:'outreach.generate',input:item.input,user,
         operationKey:item.operationKey,application:{kind:'followup',target:item.target,settings:item.input.settings}});
       executionId=result.executionId;
     }
     if(!executionId)throw retry();
     await db.rpc('apply_followup_application',{...identity,application_id:item.applicationId,execution_id:executionId,
       ...(item.recoveryPeriod?{recovery_period:item.recoveryPeriod}:{})});
   }catch{ /* Only durable state establishes success or failure. */ }
   item=await load();
 }
 if(item.status==='applied'&&item.revisionId)return item;
 if(item.status==='failed')throw new HttpError(409,'Follow-up generation failed. Existing draft unchanged.',undefined,'FOLLOWUP_FAILED');
 throw retry();
}
