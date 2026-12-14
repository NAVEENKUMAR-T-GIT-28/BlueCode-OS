import {HttpError} from '../../../core/errors/HttpError.js';
import {hunterTransport,receive} from './discovery-worker.js';

// The RPC issues a dispatch ticket exactly once. Neither replay nor a lost ack can issue another.
export async function findDecisionMakers({db,user,pid,eid,control,fetcher=fetch}){
  if(user?.role!=='owner')throw new HttpError(403,'Founder access required.');
  if(!control)throw new HttpError(423,'Domain Search is locked. Check authorization and pricing.');
  const context={sid:user.startupId,actor:user.id,pid,eid,target_domain:control.domain,policy:control.policy};
  async function rpc(extra){
    try{
      const {data,error}=await db.rpc('controlled_domain_search',{...context,...extra});
      if(error?.code==='P0045'&&!extra.ticket)return {status:'SERVICE_LIMIT_REACHED'};
      if(!error&&data?.status)return data;
    }catch{/* No automatic retry after an ambiguous reservation or settlement. */}
    throw new HttpError(503,'Lookup unconfirmed.',undefined,'DM_RECONCILIATION_REQUIRED');
  }
  const claim=await rpc({});
  if(claim.status!=='reserved')return claim;
  if(!claim.ticket||claim.op!=='hunter:dm:'+eid||claim.domain!==control.domain||!Array.isArray(claim.roles))
    throw new HttpError(503,'Invalid lookup reservation.');
  control.arm();
  const task={kind:'domain-search',controlled:true,creditUnit:control.policy.unit,domain:control.domain,limit:control.limit,op:claim.op};
  // BC07 computes actual INR from the locked tariff and measured provider unit in SQL.
  const receipt=await receive(task,null,{roles:claim.roles},hunterTransport({key:control.key,fetcher}),null,false);
  return rpc({ticket:claim.ticket,payload:receipt});
}
