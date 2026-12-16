import {HttpError} from '../../../core/errors/HttpError.js';
import {hunterTransport,receive} from './discovery-worker.js';

// The RPC issues a dispatch ticket exactly once. Neither replay nor a lost ack can issue another.
export async function findDecisionMakers({db,user,pid,eid,control,requestId,fetcher=fetch,diagnose=event=>console.info(JSON.stringify(event))}){
  if(user?.role!=='owner')throw new HttpError(403,'Founder access required.');
  if(!control)throw new HttpError(423,'Domain Search is locked. Check authorization and pricing.');
  const context={sid:user.startupId,actor:user.id,pid,eid,target_domain:control.domain,policy:control.policy};
  // Only fixed classifications and aggregate counts. Never log provider payloads, URLs or errors.
  const diagnostics={event:'controlled_dm_v2',requestId};
  const report=stage=>{
    try{diagnose({...diagnostics,stage});}catch{/* Diagnostics must not affect settlement. */}
  };
  async function rpc(extra){
    try{
      const {data,error}=await db.rpc('controlled_domain_search',{...context,...extra});
      if(error?.code==='P0045'&&!extra.ticket)return {status:'SERVICE_LIMIT_REACHED'};
      if(!error&&data?.status)return data;
    }catch{/* No automatic retry after an ambiguous reservation or settlement. */}
    report(extra.ticket?'settlement_rpc':'reservation_rpc');
    throw new HttpError(503,'Lookup unconfirmed.',undefined,'DM_RECONCILIATION_REQUIRED');
  }
  const claim=await rpc({});
  if(claim.status!=='reserved'){
    report(claim.status==='uncertain'?'held_replay':'no_dispatch');
    return claim;
  }
  if(!claim.ticket||claim.op!=='hunter:dm:'+eid||claim.domain!==control.domain||!Array.isArray(claim.roles))
    throw new HttpError(503,'Invalid lookup reservation.');
  control.arm();
  const task={kind:'domain-search',controlled:true,diagnostics,creditUnit:control.policy.unit,domain:control.domain,limit:control.limit,op:claim.op};
  // BC07 computes actual INR from the locked tariff and measured provider unit in SQL.
  const receipt=await receive(task,null,{roles:claim.roles},hunterTransport({key:control.key,fetcher}),null,false);
  Object.assign(diagnostics,{http:receipt.http,state:receipt.state,issue:receipt.issue??null,
    source:receipt.billingSource??null,ranked:receipt.items?.length??null});
  const result=await rpc({ticket:claim.ticket,payload:receipt});
  diagnostics.persisted=Number.isSafeInteger(result.count)?result.count:null;
  report(receipt.state!=='confirmed'?'receipt_rejected':
    result.status==='stale'?'stale':
    result.status==='uncertain'&&receipt.billingSource!=='unmetered'?'settlement_uncertain':
    receipt.items.length>result.count?'application_filtered':
    receipt.billingSource==='unmetered'?'billing_held':'settled');
  // Diagnostics are response-only; the immutable settlement receipt is unchanged.
  if(receipt.state==='confirmed' && result.status==='confirmed'){
    return {...result,diagnostics:{ranked:receipt.items.length,reasons:diagnostics.rejectionReasons??{},rankingIssue:receipt.issue??null}};
  }
  return result;
}
