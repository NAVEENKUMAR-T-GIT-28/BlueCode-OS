// Only a future trusted payment verifier may call activation. Never mount as an HTTP handler.
export async function activateConfirmedPeriod(database,{startupId,ownerId,planCode,paymentReference}) {
 if(!['starter','growth','pro'].includes(planCode)||typeof paymentReference!=='string'||!paymentReference.length||paymentReference.length>200||paymentReference.trim()!==paymentReference)throw new TypeError('Invalid confirmation');
 const {data,error}=await database.rpc('activate_paid_period',{sid:startupId,actor:ownerId,paid_plan:planCode,payment_ref:paymentReference});
 if(error)throw error;
 return data;
}
export function subscriptionView(row,now=Date.now()) {
 if(!row)return null;
 // claim_founder_trial returns a full database row. Project only public fields.
 const fields=['id','startup_id','plan_code','status','started_at','ends_at','created_at','cancelled_at','cancel_at_period_end'];
 const view=Object.fromEntries(fields.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
 if(['active','trialing'].includes(view.status)&&Date.parse(view.ends_at)<=now)view.status='expired';
 return view;
}
