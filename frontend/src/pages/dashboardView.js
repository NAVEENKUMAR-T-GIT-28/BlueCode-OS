const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const display=value=>count(value)??'Unavailable';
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
export function dashboardView(data={}) {
  const counts=data.counts??{};
  const prospects=(Array.isArray(data.priorityProspects)?data.priorityProspects:[])
    .filter(p=>p&&typeof p.id==='string'&&typeof p.company==='string'&&Number.isFinite(p.score)&&p.score>=90&&p.score<=100)
    .sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,3);
  return {pilotContacts:display(data.pilot?.decisionMakers),pilotReplies:display(data.pilot?.replies),
    total:display(counts.total),high:display(counts.highFit),qualified:display(counts.qualified),
    due:display(counts.followUpsDue),contacted:display(counts.contactedStage),prospects,
    activities:Array.isArray(data.activities)?data.activities:[],
    pilot:data.pilot?{total:count(data.pilot.total),qualified:count(data.pilot.qualified),drafts:count(data.pilot.drafts)}:null};
}
