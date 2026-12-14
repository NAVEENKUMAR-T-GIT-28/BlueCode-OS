import {qualificationHold} from '../../infrastructure/providers/hunter/criteria.js';
import {evaluateFit,fitConfig,validateFitInput} from './icp-fit.js';

// Only a passing fit can reach the acceptance and allowance branches in SQL.
const passCompletions = new Set([
 'qualified', 'SUBSCRIPTION_REQUIRED', 'ALLOWANCE_EXHAUSTED',
 'SERVICE_LIMIT_REACHED', 'REQUALIFICATION_POLICY_UNRESOLVED',
]);

function confirmedResult(status, result) {
 if (status === 'duplicate') throw new Error('EVALUATION_DUPLICATE');
 if (status === 'failed') {
   if (result.status === 'failed') return result;
   return {status:'failed',fitScore:null,reason:'STALE_ICP_REVISION'};
 }
 if (result.status === 'fit_passed' && passCompletions.has(status)) return result;
 if ((status === 'fit_failed' || status === 'insufficient_data') && status === result.status) return result;
 throw new Error('EVALUATION_RPC_UNCERTAIN');
}

// Only identifiers cross the caller boundary. The reservation RPC owns the snapshot.
export async function qualifyProspect({db,engine,user,prospectId,icpId,jobId=null,requestKey,founderRecovery,...extra}) {
 // SQL verifies this lease against the job, actor, item and approved revision.
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 if (jobId!==null && (!uuid.test(jobId)||!uuid.test(prospectId)||typeof requestKey!=='string'||
     !uuid.test(requestKey.slice(0,36))||requestKey.slice(36)!==':'+prospectId)) throw new Error('INVALID_EVALUATION_CONTEXT');
 if (!user?.id||!user?.startupId||!prospectId||!icpId||typeof requestKey!=='string'||!requestKey.trim()||requestKey.length>120||Reflect.ownKeys(extra).length) throw new Error('INVALID_EVALUATION_CONTEXT');
 // KI-001: the server derives the operation from the saved evidence and prior evaluation.
 if(founderRecovery && (jobId!==null||!['development','test'].includes(process.env.NODE_ENV)||user.role!=='owner'))
   throw new Error('INVALID_EVALUATION_CONTEXT');
 fitConfig();
 const call=async(name,args)=>{let r;try{r=await db.rpc(name,args);}catch{throw new Error('EVALUATION_RPC_UNCERTAIN');}if(r?.error)throw new Error('EVALUATION_RPC_REJECTED');return r?.data;};
 const identity={sid:user.startupId,actor:user.id};
 const reservation=founderRecovery ? await call('begin_founder_fit',{...identity,pid:prospectId,iid:icpId,
   prior:founderRecovery.previousId,revision:founderRecovery.revision,supplied:founderRecovery.suppliedAt,development:true})
   : await call('begin_fit_evaluation',{...identity,pid:prospectId,iid:icpId,job:jobId,req:requestKey});
 const eid=reservation?.evaluationId;
 if(typeof eid!=='string'||!eid||!reservation.input||!Object.hasOwn(reservation,'blockedReason'))throw new Error('EVALUATION_RPC_UNCERTAIN');
 if(founderRecovery&&reservation.existingStatus&&reservation.existingStatus!=='fit_processing')
   return {evaluationId:eid,status:reservation.existingStatus};
 const snapshot=structuredClone(reservation.input);
 const workerToken=jobId?requestKey.slice(0,36):null;
 const application={kind:'fit',target:{evaluationId:eid},workerToken};
 let result;
 const hold=(jobId||founderRecovery)&&qualificationHold(snapshot);
 if(hold)result={status:'insufficient_data',fitScore:null,confidence:null,components:{},reason:hold};
 else if(reservation.blockedReason!==null||!validateFitInput(snapshot))result={status:'insufficient_data',fitScore:null,reason:'SNAPSHOT_MAPPING_INCOMPLETE'};
 else try{result=await evaluateFit({engine,user,operationKey:'fit:'+eid,input:snapshot,application});}
 catch(error){
   // A non-owner or an ambiguous acknowledgement must not finish another worker's evaluation.
   if(['AI_TIMEOUT','AI_PROVIDER_ERROR','AI_SETTLEMENT_UNCERTAIN','AI_DUPLICATE_OPERATION','AI_OPERATION_CONFLICT','AI_ACCOUNTING_UNAVAILABLE'].includes(error.message))throw error;
   if(founderRecovery&&error.message!=='AI_INVALID_RESPONSE')throw error;
   result={status:'failed',fitScore:null,reason:'AI_EXECUTION_FAILED'};
 }
 // The database derives every AI-backed score from the bound execution.
 if(result.aiReceipt && !/^[1-9][0-9]*$/.test(result.aiReceipt.executionId??''))throw new Error('EVALUATION_RPC_UNCERTAIN');
 const status=result.aiReceipt
   ? await call('apply_fit_application',{...identity,eid,worker_token:workerToken,execution_id:result.aiReceipt.executionId})
   : await call('finish_fit_evaluation',{...identity,eid,result:{...result,workerToken}});
 return {evaluationId:eid,status,result:confirmedResult(status,result)};
}
