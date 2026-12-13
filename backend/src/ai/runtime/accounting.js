// Internal only. Never expose the claim token to a provider, trace or API.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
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
        if (/^[1-9]\d*$/.test(result.executionId) &&
            ['legacy','claimed','dispatching','confirmed','failed','uncertain'].includes(result.state)) {
          Object.assign(error,{executionId:result.executionId,executionState:result.state});
        }
        throw error;
      }
      if(result?.status!=='claimed' || typeof result.executionId!=='string' || !/^[1-9]\d*$/.test(result.executionId) ||
         typeof result.token!=='string' || !uuid.test(result.token)) denied(result?.status);
      return {executionId:result.executionId,token:result.token};
    },
    async dispatch(user,{operationKey,token}) {
      const result=await rpc('dispatch_ai_execution',{...identity(user,operationKey),claim_token:token});
      if(result!=='dispatching') denied(result);
    },
    async settle(user,{operationKey,token,state,usage}) {
      const receipt=Object.fromEntries(['inputTokens','outputTokens','totalTokens','latencyMs'].map(k=>[k,usage?.[k]??null]));
      const result=await rpc('settle_claimed_ai',{...identity(user,operationKey),claim_token:token,final_state:state,receipt});
      if(!['settled','duplicate'].includes(result))throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    }
  });
}
