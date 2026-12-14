const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const display=value=>count(value)??'Unavailable';
export function dashboardView(data={}) {
  const counts=data.counts??{};
  const prospects=(Array.isArray(data.priorityProspects)?data.priorityProspects:[])
    .filter(p=>p&&typeof p.id==='string'&&typeof p.company==='string'&&Number.isFinite(p.score)&&p.score>=90&&p.score<=100)
    .sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,3);
  return {total:display(counts.total),high:display(counts.highFit),qualified:display(counts.qualified),
    due:display(counts.followUpsDue),contacted:display(counts.contactedStage),prospects,
    activities:Array.isArray(data.activities)?data.activities:[],
    pilot:data.pilot?{total:count(data.pilot.total),qualified:count(data.pilot.qualified),drafts:count(data.pilot.drafts)}:null};
}
