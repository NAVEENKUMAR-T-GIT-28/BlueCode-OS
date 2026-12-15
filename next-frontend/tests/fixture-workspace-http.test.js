import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureServer} from '../api-fixture/server.mjs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {nextReview} from '../src/features/dashboard/dashboardView.js';
import {pipelinePage,livePipelineMetrics} from '../src/features/analytics/pipelineView.js';
import {resultPath} from '../src/features/discovery/discoveryProfiles.mjs';

async function withWorkspace(workspace,check){
 const server=createFixtureServer({workspace});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4199,'127.0.0.1',resolve);});
 let cookie='';
 const fixtureFetch=async(url,o)=>{
  const headers=new Headers(o.headers);
  // Each case recreates the fixture on the same fixed port. Do not reuse its socket.
  headers.set('Connection','close');
  if(cookie)headers.set('Cookie',cookie);
  const r=await fetch(url,{...o,headers});
  if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
  return r;
 };
 const client=createAuthLifecycle({mode:'fixture',base:'http://127.0.0.1:4199/api',fixtureFetch});
 try{
  const owner=await client.login('founder@example.invalid','fixture-only-password');
  await check(client,owner);
  await client.logout();
 }finally{client.dispose();await new Promise(resolve=>server.close(resolve));}
}
const criteria={name:'Initial',industries:['Technology'],roles:['CEO'],company_size:'11-50',target_company_types:'privately held',geography:'India',pain_points:'Manual work'};

test('initial ICP review, stale approval rejection, onboarding completion and trial dismissal',()=>withWorkspace('onboarding',async(c,id)=>{
 assert.equal(id.navigation.onboardingComplete,false);
 assert.equal(await c.updateStartup({founderName:'Synthetic Founder',companyName:'Initial company',product:'Product',problemSolved:'Problem'},id),true);
 assert.equal((await c.read('/startup?view=founder')).startup.companyName,'Initial company');
 const first=await c.icpAction('save',false,null,criteria,id);
 const draft=await c.icpAction('save',false,first,{...criteria,name:'Edited'},id);
 await assert.rejects(c.icpAction('approve',false,first,null,id),/revision/);
 await assert.rejects(c.finishOnboarding('https://example.invalid/book',id));
 const approved=await c.icpAction('approve',false,draft,null,id);
 assert.equal(approved.approved_at,approved.updated_at);
 const owner=await c.finishOnboarding('https://example.invalid/book',id);
 assert.equal(owner.navigation.onboardingComplete,true);
 assert.equal(await c.trialAction('dismiss',owner),true);
 await assert.rejects(c.trialAction('claim',owner));
}));

test('fixture trial profile capacity stops the next creation',()=>withWorkspace('empty',async(c,id)=>{
 await c.trialAction('claim',id);
 const {max_icps}= (await c.read('/subscriptions/plans')).plans[0];
 for(let i=0;i<max_icps;i++)await c.icpAction('save',true,null,{...criteria,name:'Synthetic '+i},id);
 await assert.rejects(c.icpAction('save',true,null,criteria,id),/capacity/);
 assert.equal((await c.read('/icp/profiles')).items.length,max_icps);
}));

test('fixture qualified company, scoped primary contact, duplicate conflict and aggregate consistency',()=>withWorkspace('populated',async(c,id)=>{
 const row=(await c.read('/prospects')).items[0];
 const [lead]=(await c.read('/leads')).items;
 assert.equal(lead.id,row.id);
 const path=resultPath({view:'decision-makers',companyId:row.id,icpId:row.icp_id});
 const [dm]=(await c.read(path)).items;
 assert.equal(dm.evaluation_id,row.evaluation_id);
 await assert.rejects(c.discoveryAction('primary',{...dm,evaluation_id:row.id},dm.contacts[0],id));
 await c.discoveryAction('primary',dm,dm.contacts[0],id);
 await assert.rejects(c.discoveryAction('primary',dm,dm.contacts[0],id));
 assert.equal((await c.read('/decision-makers')).items[0].contacts[0].primary,true);
 assert.equal(nextReview(await c.read('/dashboard?view=actions')).to,'/plans-pricing');
 await c.trialAction('claim',id);
 const actions=await c.read('/dashboard?view=actions');
 assert.equal(nextReview(actions).to,'/pipeline');
 assert.equal(nextReview({...actions,stages:{Interested:1}}).to,'/outreach');
 const dashboard=await c.read('/dashboard?view=founder'),pipe=await c.read('/pipeline');
 assert.ok(pipelinePage(pipe));
 assert.equal(dashboard.counts.total,pipe.pagination.total);
 assert.equal(dashboard.priorityProspects[0].id,pipe.data[0].id);
 const metrics=livePipelineMetrics(pipe.summary);
 assert.equal(metrics.stages['Ready to contact'],dashboard.counts.qualified);
 assert.equal(metrics.positiveReplies,0);
 assert.equal(metrics.meetingsBooked,'Unavailable');
}));
