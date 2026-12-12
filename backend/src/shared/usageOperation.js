import { db } from '../infrastructure/database/supabase.js';
import { HttpError, ok } from './helpers.js';

// The caller must derive the key and payload from a stable server-side action.
// Only the transaction that inserts the reservation gets permission to dispatch.
export async function reserveUsage({startupId,userId,kind,key}) {
  if (typeof key!=='string' || !key.trim() || key.length>200) throw new Error('Stable usage operation key required');
  const reservation = {startup_id:startupId,user_id:userId,kind,operation_key:key,
    units:0,outcome:'pending',cost_inr:null};
  const inserted = ok(await db.from('usage_events').upsert(reservation,{
    onConflict:'startup_id,operation_key',ignoreDuplicates:true
  }).select('id,outcome').maybeSingle());
  if (inserted) return {dispatch:true,...inserted};
  const prior = ok(await db.from('usage_events').select('id,user_id,kind,outcome')
    .eq('startup_id',startupId).eq('operation_key',key).single());
  if (prior.kind!==kind || prior.user_id!==userId) throw new HttpError(409,'Usage operation identity conflict');
  return {dispatch:false,id:prior.id,outcome:prior.outcome};
}

// Reconciliation calls this with the observed receipt, without calling the provider.
export async function settleUsage({startupId,key,outcome,units,costInr}) {
  if (!['confirmed','failed','uncertain'].includes(outcome)) throw new Error('Invalid settlement outcome');
  if (!Number.isSafeInteger(units) || units<0 || (outcome!=='confirmed' && units!==0)) throw new Error('Invalid consumed allowance');
  const patch={outcome,units};
  if (costInr!=null) patch.cost_inr=costInr;
  return ok(await db.from('usage_events').update(patch).eq('startup_id',startupId)
    .eq('operation_key',key).select('id,outcome,units,cost_inr').single());
}
