const receiptFields=['inputTokens','outputTokens','totalTokens','latencyMs'];
function validReceipt(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r) || Object.keys(r).length !== receiptFields.length) return false;
  if (!receiptFields.every(k=>Object.hasOwn(r,k) && (r[k]===null || (Number.isFinite(r[k]) && r[k]>=0 && r[k]<=Number.MAX_SAFE_INTEGER && (k==='latencyMs' || Number.isSafeInteger(r[k])))))) return false;
  return r.totalTokens === (r.inputTokens===null || r.outputTokens===null ? null : r.inputTokens+r.outputTokens);
}
// Internal only. Never expose the claim token to a provider, trace or API.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
// BIGINT travels as canonical decimal text, including above Number.MAX_SAFE_INTEGER.
function validId(id) {
  return typeof id==='string' && /^[1-9]\d{0,18}$/.test(id) && (id.length<19 || id<='9223372036854775807');
}
function denied(status) {
  if (['SUBSCRIPTION_REQUIRED','ALLOWANCE_EXHAUSTED','SERVICE_LIMIT_REACHED'].includes(status)) throw new Error(status);
  if (status === 'incompatible') throw new Error('AI_OPERATION_CONFLICT');
  throw new Error('AI_ACCOUNTING_UNAVAILABLE');
}
export function createAccounting({db}) {
  async function rpc(name,args) {
    let result;
    try { result=await db.rpc(name,args); } catch { throw new Error('AI_ACCOUNTING_UNAVAILABLE'); }
    if(result?.error) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    return result?.data;
  }
  const identity=(user,operationKey)=>({sid:user.startupId,actor:user.id,op:operationKey});
  return Object.freeze({
    async reserve(user,{operationKey,workflowId,promptVersion,model,provider,requestHash,traceId}) {
      if(provider !== 'ollama') throw new Error('AI_CONFIGURATION_ERROR');
      const result=await rpc('claim_ai_execution',{...identity(user,operationKey),workflow:workflowId,
        version:promptVersion,model,request_hash:requestHash,trace_id:traceId});
      if(result?.status==='duplicate') {
        const error=new Error('AI_DUPLICATE_OPERATION');
        if (validId(result.executionId) &&
            (!Object.hasOwn(result,'outcome') || result.state==='legacy' ||
              result.outcome===(['claimed','dispatching'].includes(result.state)?'pending':result.state)) &&
            ['legacy','claimed','dispatching','confirmed','failed','uncertain'].includes(result.state)) {
          Object.assign(error,{executionId:result.executionId,executionState:result.state});
        }
        throw error;
      }
      if(result?.status!=='claimed' || !validId(result.executionId) ||
         typeof result.token!=='string' || !uuid.test(result.token)) denied(result?.status);
      return {executionId:result.executionId,token:result.token};
    },
    async retrieve(user,{operationKey,executionId,workflowId,promptVersion,model,requestHash}) {
      if(!validId(executionId)) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
      const result=await rpc('retrieve_ai_execution_result',{...identity(user,operationKey),execution_id:executionId,
        workflow:workflowId,version:promptVersion,model,request_hash:requestHash});
      if(result?.status==='completed' && result.executionId===executionId && Object.keys(result).length===5 &&
         result.result && typeof result.result==='object' && !Array.isArray(result.result) && Object.keys(result.result).length) {
        if (!validReceipt(result.receipt) || typeof result.traceId !== 'string' || !/^[a-f0-9]{32}$/.test(result.traceId)) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
        return {status:'completed',executionId,result:result.result,receipt:result.receipt,traceId:result.traceId};
      }
      if(['not_found','historical','pending','uncertain','failed'].includes(result?.status) && Object.keys(result).length===1) return {status:result.status};
      throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    },
    async dispatch(user,{operationKey,token}) {
      const result=await rpc('dispatch_ai_execution',{...identity(user,operationKey),claim_token:token});
      if(result!=='dispatching') denied(result);
    },
    // P03: successful completion has a dedicated atomic result/receipt RPC.
    async complete(user,{operationKey,token,usage,output}) {
      if(typeof token!=='string' || !uuid.test(token) || !output || typeof output!=='object' || Array.isArray(output) || !Object.keys(output).length) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
      const receipt=Object.fromEntries(['inputTokens','outputTokens','totalTokens','latencyMs'].map(k=>[k,usage?.[k]??null]));
      const result=await rpc('complete_ai_execution',{...identity(user,operationKey),claim_token:token,receipt,validated_result:output});
      if(!['settled','duplicate'].includes(result)) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    },
    async settle(user,{operationKey,token,state,usage}) {
      const receipt=Object.fromEntries(['inputTokens','outputTokens','totalTokens','latencyMs'].map(k=>[k,usage?.[k]??null]));
      const result=await rpc('settle_claimed_ai',{...identity(user,operationKey),claim_token:token,final_state:state,receipt});
      if(!['settled','duplicate'].includes(result))throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    }
  });
}
