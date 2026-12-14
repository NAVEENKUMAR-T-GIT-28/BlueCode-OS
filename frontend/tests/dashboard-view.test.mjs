import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardView} from '../src/pages/dashboardView.js';
test('dashboard never substitutes qualification or list length for missing counts',()=>{
 const view=dashboardView({counts:{qualified:4,total:0},priorityProspects:[{id:'a',company:'A',score:95}]});
 assert.equal(view.high,'Unavailable');assert.equal(view.qualified,4);assert.equal(view.total,0);
 assert.equal(view.due,'Unavailable');assert.equal(view.contacted,'Unavailable');
 assert.equal(dashboardView({counts:{highFit:7,contactedStage:0,followUpsDue:2}}).high,7);
});
test('priority list excludes invalid scores and sorts ties deterministically',()=>{
 const row=(id,score)=>({id,company:id,score});
 const view=dashboardView({priorityProspects:[row('z',95),row('a',95),row('b',100),row('c',90),row('d',89),row('e',null),row('f',101)]});
 assert.deepEqual(view.prospects.map(p=>p.id),['b','a','z']);
 assert.deepEqual(dashboardView().activities,[]);
});
test('pilot preserves zero and unavailable values without inventing a period',()=>{
 assert.equal(dashboardView().pilot,null);
 assert.deepEqual(dashboardView({pilot:{total:0,qualified:null,drafts:18}}).pilot,{total:0,qualified:null,drafts:18});
});
