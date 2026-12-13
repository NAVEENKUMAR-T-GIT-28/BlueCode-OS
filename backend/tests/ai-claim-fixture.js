// Synthetic RPC reply. Never use a real claim token in test output.
export const claim=Object.freeze({status:'claimed',executionId:'123',token:'12345678-1234-4234-8234-123456789abc'});
export function ownershipReply(name) {
  if(name==='claim_ai_execution')return claim;
  if(name==='dispatch_ai_execution')return 'dispatching';
  if(['settle_claimed_ai','complete_ai_execution'].includes(name))return 'settled';
  throw Error('Unexpected AI RPC');
}
