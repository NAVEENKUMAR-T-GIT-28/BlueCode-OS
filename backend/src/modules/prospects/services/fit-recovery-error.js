// Only allowlisted codes enter logs or the public conflict response.
export function classifyFitRecoveryError(error) {
  const code=error?.message;
  if(code==='AI_DUPLICATE_OPERATION') {
    if(error.executionState==='uncertain') return {reason:'AI_RECOVERY_UNCERTAIN',conflict:true,message:'Previous AI execution is uncertain. Reconciliation is required before another evaluation.'};
    return {reason:'AI_RECOVERY_PENDING',conflict:true,message:'An existing AI execution cannot be replayed. Refresh results or request reconciliation.'};
  }
  if(code==='AI_OPERATION_CONFLICT') return {reason:code,conflict:true,message:'The existing AI execution has a different request identity. Reconciliation is required.'};
  const known=['AI_TIMEOUT','AI_PROVIDER_ERROR','AI_SETTLEMENT_UNCERTAIN','AI_ACCOUNTING_UNAVAILABLE','AI_BUSY','AI_INVALID_RESPONSE','EVALUATION_RPC_REJECTED','EVALUATION_RPC_UNCERTAIN'];
  return {reason:known.includes(code)?code:'FIT_RECOVERY_UNKNOWN',conflict:false};
}
