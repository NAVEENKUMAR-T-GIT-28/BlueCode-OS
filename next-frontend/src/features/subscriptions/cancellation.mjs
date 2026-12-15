const time=v=>typeof v==='string'?Date.parse(v):NaN;
const sameTime=(a,b)=>Number.isFinite(time(a))&&time(a)===time(b);
export function cancellable(state,now=Date.now()){
 const s=state?.subscription;
 return state?.active===true&&s?.cancel_at_period_end===false&&s.cancelled_at==null&&time(s.started_at)<=now&&time(s.ends_at)>now&&((s.plan_code==='trial'&&s.status==='trialing')||(['starter','growth','pro'].includes(s.plan_code)&&s.status==='active'));
}
export function samePeriod(a,b){return !!a&&!!b&&a.plan_code===b.plan_code&&sameTime(a.started_at,b.started_at)&&sameTime(a.ends_at,b.ends_at)&&a.status===b.status&&a.cancel_at_period_end===b.cancel_at_period_end;}
export function historyMatch(history,sub){
 if(history?.page!==1||!Array.isArray(history.items))return null;
 const matches=history.items.filter(r=>samePeriod(r,sub));
 return matches.length===1&&typeof matches[0].id==='string'&&matches[0].id?matches[0]:null;
}
export function cancelled(before,after){
 if(!after||before.plan_code!==after.plan_code||!sameTime(before.started_at,after.started_at)||!Number.isFinite(time(after.cancelled_at)))return false;
 if(before.plan_code==='trial')return after.status==='cancelled'&&time(after.ends_at)>time(before.started_at)&&time(after.ends_at)<=time(before.ends_at);
 return after.status==='active'&&after.cancel_at_period_end===true&&sameTime(before.ends_at,after.ends_at);
}
