import {z} from 'zod';
import {aiError} from './errors.js';

// Server only. Supply the service client and the authenticated Founder ID from
// the verified session, never a workspace or subscription from the request body.
export async function createAiUsage({db,userId}) {
  if (!z.string().uuid().safeParse(userId).success) throw aiError('AI_ACCESS_DENIED');
  const user=await lookup(db.from('users').select('id,startup_id').eq('id',userId));
  const sub=await lookup(db.from('subscriptions').select('id').eq('startup_id',user.startup_id)
    .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1));
  const actor=Object.freeze({userId:user.id,startupId:user.startup_id,subscriptionId:sub.id});

  // The locked RPC rechecks membership, current subscription and eligibility.
  // Only the database decides the billing cycle, remaining budget and winner.
  async function rpc(name,args) {
    if (args.actor!==actor.userId || args.sid!==actor.startupId) throw aiError('AI_ACCESS_DENIED');
    if (name==='reserve_ai_run') {
      if (args.metadata?.subscriptionId!==actor.subscriptionId) throw aiError('AI_ACCESS_DENIED');
    } else if (name!=='finish_ai_run') {
      throw aiError('AI_ACCESS_DENIED');
    }
    // Settlement is matched to the original subscription by SQL even if a new
    // plan became current between inference and receipt recovery.
    return db.rpc(name,args);
  }

  // Trusted reconciliation only. Replay an observed settlement, never inference.
  // Without evidence leave the reservation held, regardless of age.
  async function reconcile({operationKey,receipt,outcome,consumed}) {
    const result=await rpc('finish_ai_run',{sid:actor.startupId,actor:actor.userId,
      op_key:operationKey,result_meta:receipt,final_state:outcome,consumed});
    if (result?.error!==null || result.data!==null) throw aiError('AI_USAGE_RECORD_FAILED');
  }
  return {actor,accounting:{rpc},reconcile};
}

async function lookup(query) {
  const {data,error}=await query.maybeSingle();
  if (error) throw aiError('AI_USAGE_RECORD_FAILED');
  if (!data) throw aiError('AI_ACCESS_DENIED');
  return data;
}
