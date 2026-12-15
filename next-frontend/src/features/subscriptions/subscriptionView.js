export function periodDays(end, now = Date.now()) {
  const remaining = Date.parse(end) - now;
  return Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining / 86400000)) : null;
}
export function periodMatches(subscription, usage) {
  return !!subscription && usage?.active === true &&
    (!subscription.id || subscription.id === usage.subscriptionId) &&
    Date.parse(subscription.started_at) === Date.parse(usage.periodStart) &&
    Date.parse(subscription.ends_at) === Date.parse(usage.periodEnd);
}
export function cancellationMessage(subscription) {
  return subscription.plan_code === 'trial'
    ? 'Cancel your trial permanently? New metered operations will stop immediately.'
    : 'Schedule cancellation at the end of this paid period? Access continues until the period ends.';
}

const validCount=value=>Number.isSafeInteger(value)&&value>=0;
export const planValue=value=>validCount(value)?value.toLocaleString('en-IN'):'Unavailable';
export const planPrice=value=>validCount(value)?`₹${planValue(value)}`:'Unavailable';
export function allowance(usage,category){
 if(usage?.active!==true||!Array.isArray(usage.categories))return null;
 const rows=usage.categories.filter(row=>row?.category===category);
 if(rows.length!==1)return null;
 const {limit,consumed,reserved,remaining}=rows[0];
 if(![limit,consumed,reserved,remaining].every(validCount)||consumed+reserved+remaining!==limit)return null;
 return {limit,consumed,reserved,remaining};
}
export function formatDate(value,withTime=false){
 if(!value||!Number.isFinite(Date.parse(value)))return 'Unavailable';
 return new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',...(withTime?{hour:'numeric',minute:'2-digit',timeZoneName:'short'}:{})}).format(new Date(value));
}

export function visiblePlans(plans,state) {
  return plans.filter(plan=>plan.code!=='trial'||(state?.active===true&&state.subscription?.plan_code==='trial')||(state?.trialEligible===true&&state.trialOfferDismissed!==true));
}
