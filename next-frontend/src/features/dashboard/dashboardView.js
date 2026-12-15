const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
export const display=value=>count(value)??'Unavailable';
export function dashboardView(data={}) {
  data=data??{};
  const counts=data.counts??{};
  const prospects=(Array.isArray(data.priorityProspects)?data.priorityProspects:[])
    .filter(p=>p&&typeof p.id==='string'&&typeof p.company==='string'&&Number.isFinite(p.score)&&p.score>=90&&p.score<=100)
    .sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,3);
  return {total:display(counts.total),high:display(counts.highFit),qualified:display(counts.qualified),
    due:display(counts.followUpsDue),contacted:display(counts.contactedStage),prospects,
    activities:Array.isArray(data.activities)?data.activities.filter(a=>a&&(typeof a.id==="string"&&a.id.trim()!==""||Number.isSafeInteger(a.id)&&a.id>=0)):[],
    pilot:data.pilot?{total:count(data.pilot.total),qualified:count(data.pilot.qualified),drafts:count(data.pilot.drafts)}:null};
}

export function nextReview(data={}) {
  if(count(data.stages?.Interested)>0)
    return {text:'Review positive replies in Mail activity',to:'/outreach',label:'Review replies'};
  if(data.active!==true)
    return {text:'Check your subscription before starting new outreach',to:'/plans-pricing',label:'View plans'};
  if(count(data.counts?.followUpsDue)>0)
    return {text:'Review due follow-ups',to:'/follow-ups',label:'View follow-ups'};
  if(count(data.stages?.['Ready to contact'])>0)
    return {text:'Check eligible contacts for qualified companies',to:'/pipeline',label:'View pipeline'};
  return {text:'Review saved companies and their ICP fit evidence',to:'/prospects',label:'View prospects'};
}

export function nextAction({due,qualified}) {
 if(count(due)>0)return {text:"Review due follow-ups",to:"/follow-ups",label:"View follow-ups"};
 if(count(qualified)>0)return {text:"Check eligible contacts for qualified companies",to:"/leads",label:"View leads"};
 return {text:count(due)===null||count(qualified)===null?"Workspace metrics unavailable — review saved evidence":"Review saved companies and their ICP fit evidence",to:"/prospects",label:"View prospects"};
}

// Presentation only: never derive accounting balances or qualification rates.
export function dashboardUsage(usage, category) {
  if (usage?.active !== true || !Array.isArray(usage.categories)) return null;
  const matches = usage.categories.filter(row => row?.category === category);
  if (matches.length !== 1) return null;
  const {limit, consumed, reserved, remaining} = matches[0];
  if ([limit, consumed, reserved, remaining].some(v => count(v) === null)) return null;
  if (consumed + reserved + remaining !== limit) return null;
  return {limit, consumed, reserved, remaining};
}
export function dashboardEngagement(pilot) {
  return Object.fromEntries(['decisionMakers','contacted','opened','clicked','replies','positive','neutral','negative','unknown','booked','queued','requested','drafts'].map(key => [key, count(pilot?.[key])]));
}
