// Server-owned identity and metadata only. No public route or diagnostic billing.
export function createAccounting({db}) {
  async function rpc(name,args) {
    let result;
    try { result=await db.rpc(name,args); } catch { throw new Error('AI_ACCOUNTING_UNAVAILABLE'); }
    if(result?.error) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    return result?.data;
  }
  const identity=(user,operationKey)=>({sid:user.startupId,actor:user.id,op:operationKey});
  return Object.freeze({
    async reserve(user,{operationKey,workflowId,promptVersion,model,provider}) {
      // Schema 35 writes Ollama and zero direct cost inside the RPC.
      if(provider !== 'ollama') throw new Error('AI_CONFIGURATION_ERROR');
      const state=await rpc('reserve_ai_execution',{...identity(user,operationKey),workflow:workflowId,version:promptVersion,model});
      if(state==='reserved')return;
      if(state==='duplicate')throw new Error('AI_DUPLICATE_OPERATION');
      if(['SUBSCRIPTION_REQUIRED','ALLOWANCE_EXHAUSTED','SERVICE_LIMIT_REACHED'].includes(state))throw new Error(state);
      throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    },
    async settle(user,{operationKey,state,usage}) {
      const receipt=Object.fromEntries(['inputTokens','outputTokens','totalTokens','latencyMs'].map(k=>[k,usage?.[k]??null]));
      const result=await rpc('settle_ai_execution',{...identity(user,operationKey),final_state:state,receipt});
      if(!['settled','duplicate'].includes(result))throw new Error('AI_ACCOUNTING_UNAVAILABLE');
    }
  });
}
