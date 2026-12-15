import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardView,display,nextAction} from '../src/features/dashboard/dashboardView.js';
import {readFileSync} from 'node:fs';
test('missing metrics are not zero',()=>{assert.equal(dashboardView(null).total,'Unavailable');assert.equal(display(0),0);for(const v of [null,-1,NaN,'3',1.5])assert.equal(display(v),'Unavailable');});
test('priority list only includes valid high scores',()=>{assert.deepEqual(dashboardView({priorityProspects:[{id:'a',company:'A',score:89},{id:'b',company:'B',score:95},{id:'c',company:'C',score:100}]}).prospects.map(p=>p.id),['c','b']);});
test('pilot counts preserve unknown values',()=>{assert.deepEqual(dashboardView({pilot:{total:0,drafts:null}}).pilot,{total:0,qualified:null,drafts:null});});
test('recommendations prioritize recorded due work',()=>{assert.equal(nextAction({due:1,qualified:3}).to,'/follow-ups');assert.equal(nextAction({due:0,qualified:3}).to,'/leads');assert.match(nextAction({}).text,/unavailable/);});
test('dashboard routes lazy and passive trial blocked',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');assert.match(read('src/app/(founder)/dashboard/page.js'),/features\/dashboard\/Dashboard/);assert.match(read('src/app/(founder)/next-best-action/page.js'),/features\/dashboard\/NextBestAction/);assert.match(read('src/features/dashboard/Dashboard.jsx'),/if\(typeof auth.trialAction!=="function"\|\|busy\)return/);});

test('real dashboard numeric activity IDs are preserved',()=>{
 const activities=[{id:3,title:'ICP approved'},{id:2,title:'ICP approved'},{id:'mock-1'}, {id:null}];
 assert.deepEqual(dashboardView({activities,counts:{highFit:1},priorityProspects:[]}).activities,activities.slice(0,3));
 assert.deepEqual(dashboardView({counts:{highFit:1},priorityProspects:[]}).prospects,[]);
});
test('dashboard usage preserves server balances and separates email categories',async()=>{
 const {dashboardUsage}=await import('../src/features/dashboard/dashboardView.js');
 const usage={active:true,categories:[{category:'prospects',limit:400,consumed:10,reserved:0,remaining:390},{category:'emails',limit:600,consumed:0,reserved:0,remaining:600},{category:'reply',limit:600,consumed:0,reserved:0,remaining:600}]};
 assert.deepEqual(dashboardUsage(usage,'prospects'),{limit:400,consumed:10,reserved:0,remaining:390});
 assert.equal(dashboardUsage(usage,'emails').remaining,600);
 assert.equal(dashboardUsage(usage,'reply').remaining,600);
 assert.equal(dashboardUsage({...usage,active:false},'prospects'),null);
 assert.equal(dashboardUsage({...usage,categories:[...usage.categories,usage.categories[0]]},'prospects'),null);
 assert.equal(dashboardUsage({...usage,categories:[{...usage.categories[0],remaining:null}]},'prospects'),null);
});
test('dashboard engagement preserves zero and unavailable without deriving fit rate',async()=>{
 const {dashboardEngagement}=await import('../src/features/dashboard/dashboardView.js');
 const result=dashboardEngagement({opened:0,drafts:null,booked:null,fitRate:100});
 assert.equal(result.opened,0);assert.equal(result.drafts,null);assert.equal(result.booked,null);assert.equal(result.replies,null);assert.equal('fitRate' in result,false);
});

test('clean dashboard preserves hero and retained operational presentation helpers',()=>{
 const read=p=>readFileSync(new URL('../src/features/dashboard/'+p,import.meta.url),'utf8');
 const page=read('Dashboard.jsx'), sections=read('DashboardSections.jsx'), email=read('EmailSubmissions.jsx');
 for(const component of ['PilotProgress','PriorityEmpty','RecentActivity'])assert.match(page,new RegExp('<'+component+'\\b'));
 assert.match(page,/Turn your ICP into your next best conversation/);
 for(const component of ['UsageCard','Engagement','EmailSubmissions'])assert.doesNotMatch(page,new RegExp('<'+component+'\\b'));
 assert.match(sections,/export function UsageCard/);
 assert.match(sections,/export function Engagement/);
 assert.match(page,/useFounderRead\('\/dashboard\?view=founder'\)/);
 assert.match(sections,/dashboardUsage\(usage,key\)/);
 assert.match(email,/dashboardUsage\(usage, category\)/);
 assert.match(sections,/Progress unavailable/);
 assert.match(sections,/aria-valuetext/);
 assert.doesNotMatch(sections,/fitRate/);
});
test('reserved units and invalid accounting remain server-owned',async()=>{
 const {dashboardUsage}=await import('../src/features/dashboard/dashboardView.js');
 const row={category:'prospects',limit:400,consumed:10,reserved:20,remaining:370};
 assert.equal(dashboardUsage({active:true,categories:[row]},'prospects').remaining,370);
 assert.equal(dashboardUsage({active:true,categories:[{...row,remaining:390}]},'prospects'),null);
});

test('dashboard preserves founder-first section order and original KPI labels',()=>{
 const page=readFileSync(new URL('../src/features/dashboard/Dashboard.jsx',import.meta.url),'utf8');
 const markers=['className="welcome-panel"','className="stats-grid"','<PilotProgress','Recommended next steps','Priority prospects','<RecentActivity','15-day founder pilot'];
 let previous=-1; for(const marker of markers){const index=page.indexOf(marker);assert.ok(index>previous,marker);previous=index;}
 for(const label of ['Prospects in workspace','Hot + High fit','Contacted / in conversation','Follow-ups due'])assert.ok(page.includes('label="'+label+'"'));
});
