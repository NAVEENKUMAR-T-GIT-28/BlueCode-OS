import {evaluateFit,fitConfig,validateFitInput} from './icp-fit.js';
// Only identifiers cross the caller boundary. The reservation RPC owns the snapshot.
export async function qualifyProspect({db,engine,user,prospectId,icpId,jobId=null,requestKey,env=process.env,...extra}) {
 fitConfig(env);
 if (!user?.id||!user?.startupId||!prospectId||!icpId||typeof requestKey!=='string'||!requestKey.trim()||requestKey.length>120||Object.keys(extra).length) throw new Error('INVALID_EVALUATION_CONTEXT');
 const call=async(name,args)=>{let r;try{r=await db.rpc(name,args);}catch{throw new Error('EVALUATION_RPC_UNCERTAIN');}if(r.error)throw new Error('EVALUATION_RPC_REJECTED');return r.data;};
 const identity={sid:user.startupId,actor:user.id};
 const reservation=await call('begin_fit_evaluation',{...identity,pid:prospectId,iid:icpId,job:jobId,req:requestKey});
 const eid=reservation?.evaluationId;
 if(typeof eid!=='string'||!eid||!reservation.input||!Object.hasOwn(reservation,'blockedReason'))throw new Error('EVALUATION_RPC_UNCERTAIN');
 const snapshot=structuredClone(reservation.input);
 let result;
 if(reservation.blockedReason!==null||!validateFitInput(snapshot))result={status:'insufficient_data',fitScore:null,reason:'SNAPSHOT_MAPPING_INCOMPLETE'};
 else try{result=await evaluateFit({engine,user,operationKey:'fit:'+eid,input:snapshot,env});}
 catch(error){if(error.message==='AI_SETTLEMENT_UNCERTAIN')throw error;result={status:'failed',fitScore:null,reason:'AI_EXECUTION_FAILED'};}
 const status=await call('finish_fit_evaluation',{...identity,eid,result});
 return {evaluationId:eid,status,result};
}
