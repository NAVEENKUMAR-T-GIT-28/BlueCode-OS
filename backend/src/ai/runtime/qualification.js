import {evaluateFit,fitConfig,validateFitInput} from './icp-fit.js';
// Internal caller must supply a server-owned normalized snapshot, never an HTTP body.
export async function qualifyProspect({db,engine,user,prospectId,icpId,jobId=null,revision,requestKey,input,env=process.env}) {
 fitConfig(env);
 if (!user?.id||!user?.startupId||!validateFitInput(input)||!revision||!requestKey) throw new Error('INVALID_EVALUATION_CONTEXT');
 const snapshot=structuredClone(input);
 const call=async(name,args)=>{let r;try{r=await db.rpc(name,args);}catch{throw new Error('EVALUATION_RPC_UNCERTAIN');}if(r.error)throw new Error('EVALUATION_RPC_REJECTED');return r.data;};
 const identity={sid:user.startupId,actor:user.id};
 const eid=await call('begin_fit_evaluation',{...identity,pid:prospectId,iid:icpId,job:jobId,revision,req:requestKey,snapshot});
 if(typeof eid!=='string'||!eid)throw new Error('EVALUATION_RPC_UNCERTAIN');
 let result;
 try{result=await evaluateFit({engine,user,operationKey:'fit:'+eid,input:snapshot,env});}
 catch(error){if(error.message==='AI_SETTLEMENT_UNCERTAIN')throw error;result={status:'failed',fitScore:null,reason:'AI_EXECUTION_FAILED'};}
 const status=await call('finish_fit_evaluation',{...identity,eid,result});
 return {evaluationId:eid,status,result};
}
