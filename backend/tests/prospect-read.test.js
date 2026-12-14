import test from 'node:test';
import {industryMapper} from '../src/infrastructure/providers/hunter/industries.js';
import {oneSearch} from '../scripts/founder-providers.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

Object.assign(process.env,{JWT_SECRET:'only-for-the-local-prospect-contract-test',
 SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'local-test',
 HUNTER_API_KEY:'fixture',Hunter_Lock_Key:'false'});
const {createApp}=await import('../src/app.js');
const {signToken}=await import('../src/core/middleware/auth.js');

// Exercise the active cookie and targeted read contracts. The legacy global
// workspace endpoint must not be remounted to satisfy a prospect list request.
test('Founder loads workspace context and resolves outreach identity through scoped prospect reads',async t=>{
 const user={id:randomUUID(),startup_id:randomUUID(),role:'owner'};
 const session={id:randomUUID(),user_id:user.id,startup_id:user.startup_id,expires_at:new Date(Date.now()+60000).toISOString()};
 const outreach={prospectId:randomUUID()};
 const company={id:outreach.prospectId,company:'Acme',company_size:'11-50',exact_fit_score:73,
   contacts:[{name:'Alex',primary:true}],signals:[{type:'trigger',description:'Expansion'}]};
 const origin='http://localhost:5173';
 const app=createApp({corsOrigins:[origin]});
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port+'/api';
 const request=globalThis.fetch;
 const cookie='bc_access='+signToken(user,session);
 const rpc=[],statuses=[];
 let scopedContactFixture=null;
 const icpId=randomUUID(),jobId=randomUUID(),contact=randomUUID(),evaluation=randomUUID();
 const control=oneSearch(industryMapper(['Software Development']),{});
 app.locals.founderProviders={discovery:control};
 const profile={id:icpId,is_approved:true,approved_at:'v1',updated_at:'v1',industries:['Software Development'],
   geography:'India',company_size:'11–50 employees, 51–200 employees',roles:['Founder','CEO','HR Manager'],
   target_company_types:'Growing companies looking to acquire new customers.'};
 const rows={founder_sessions:session,users:user,startups:{status:'active',product:'Software',problem_solved:'Manual work'},icps:[profile]};
 t.mock.method(globalThis,'fetch',async(input,init)=>{
   const url=new URL(input);
   if(url.origin===new URL(base).origin){
     assert.equal(init.credentials,'include');
     assert.equal(init.headers.get('X-CSRF-Token'),'bluecode-browser');
     init.headers.set('Cookie',cookie);
     init.headers.set('Origin',origin);
     const response=await request(input,init);
     statuses.push(response.status);
     return response;
   }
   assert.equal(url.hostname,'fixture.invalid');
   const name=url.pathname.split('/').pop();
   if(url.pathname.includes('/rpc/')){
     const body=JSON.parse(init.body);
     assert.equal(body.sid,user.startup_id);
     assert.equal(body.actor,user.id);
     rpc.push(name);
     if(name==='read_discovery'){
       if(scopedContactFixture){
         assert.equal(body.options.prospectId,company.id);
         assert.equal(body.options.icpId,icpId);
         assert.ok(['contacts','leads'].includes(body.options.view));
         const eligible=body.options.view==='leads'&&scopedContactFixture==='eligible';
         return Response.json({items:eligible?[{...company,contacts:[]}]:[],total:eligible?1:0,page:1,limit:25});
       }
       return Response.json({items:[company],total:1});
     }
     if(name==='choose_primary'){
       assert.equal(body.contact,contact);
       assert.equal(body.evaluation,evaluation);
       return Response.json(true);
     }
     assert.ok(['submit_discovery','discovery_progress'].includes(name));
     if(name==='submit_discovery'){
       assert.equal(body.iid,icpId);
       assert.equal(body.batch,25);
     }
     return Response.json({jobId,status:'queued',requestedCount:25,effectiveCount:25});
   }
   if(name!=='startups')assert.equal(url.searchParams.get('startup_id'),'eq.'+user.startup_id);
   return Response.json(rows[name]);
 });
 const source=await readFile(new URL('../../frontend/src/api.js',import.meta.url),'utf8');
 const client=source.replaceAll('import.meta.env',JSON.stringify({VITE_API_URL:base}));
 const {api,post}=await import('data:text/javascript;base64,'+Buffer.from('const localStorage={removeItem(){}};\n'+client).toString('base64'));
 const workspace=await api('/icp/profiles');
 assert.equal(workspace.items[0].id,icpId);
 assert.equal(workspace.discovery[icpId].field,'company_size');
 assert.equal('prospects' in workspace,false);
 assert.equal(rpc.length,0);
 const list=await api('/prospects?icpId='+icpId);
 const [record]=list.items;
 assert.equal(record.id,outreach.prospectId);
 assert.equal(record.contacts.find(c=>c.primary).name,'Alex');
 assert.equal(record.exact_fit_score,73);
 assert.equal(record.company_size,'11-50');
 assert.equal(record.signals.find(s=>s.type==='trigger').description,'Expansion');
 assert.deepEqual((await api('/prospects/'+record.id)).items,list.items);
 await api('/leads');
 await api('/decision-makers');
 assert.deepEqual(rpc,Array(4).fill('read_discovery'));
 const payload={icpId,idempotencyKey:randomUUID(),batchSize:25};
 await assert.rejects(post('/prospects/discover',{...payload,remaining:20}),{status:400});
 assert.equal((await request(base+'/prospects/discover',{method:'POST',headers:{origin,cookie}})).status,403);
 profile.exclusions='Do not include competitors';
 await assert.rejects(post('/prospects/discover',payload),{status:422,code:'UNSUPPORTED_EXCLUSIONS'});
 assert.equal(control.ready(),false);
 assert.equal(rpc.includes('submit_discovery'),false);
 profile.exclusions='';
 await assert.rejects(post('/prospects/discover',payload),{status:422,code:'UNSUPPORTED_COMPANY_SIZE'});
 profile.company_size='11-50';
 await assert.rejects(post('/prospects/discover',payload),{status:422,code:'UNSUPPORTED_TARGET_COMPANY_TYPES'});
 profile.target_company_types='privately held';
 rows.startups.product='x'.repeat(601);
 await assert.rejects(post('/prospects/discover',payload),{status:422,code:'INCOMPLETE_OFFERING'});
 rows.startups.product='Software';
 assert.equal(rpc.includes('submit_discovery'),false);
 assert.equal((await post('/prospects/discover',payload)).jobId,jobId);
 assert.equal(statuses.at(-1),202);
 await api('/prospects/discovery-jobs/'+jobId);
 assert.deepEqual(rpc.slice(4),['submit_discovery','discovery_progress']);
 const choose=body=>api('/decision-makers/'+contact,{method:'PATCH',body:JSON.stringify(body)});
 await assert.rejects(choose({primary:true}),{status:400});
 assert.deepEqual(await choose({primary:true,evaluationId:evaluation}),{primary:true});
 assert.equal(rpc.filter(x=>x==='choose_primary').length,1);
 const scoped='/prospects/'+company.id+'/decision-makers?icpId='+icpId;
 scopedContactFixture='eligible';
 const empty=await api(scoped);
 assert.equal(empty.total,1);
 assert.deepEqual(empty.items[0].contacts,[]);
 assert.equal(statuses.at(-1),200);
 scopedContactFixture='ineligible';
 await assert.rejects(api(scoped),{status:404});
 assert.equal(statuses.at(-1),404);
});

test('Founder can browse draft and stale profiles but search only a current approval',async()=>{
 const {discoveryProfiles}=await import('../../frontend/src/lib/discoveryProfiles.mjs');
 const approved={id:'a',name:'Current',is_approved:true,approved_at:'v1',updated_at:'v1'};
 const profiles=discoveryProfiles([approved,{...approved,id:'b',updated_at:'v2'},
   {...approved,id:'c',is_approved:false},{id:'d',name:'Draft'}]);
 assert.deepEqual(profiles.map(p=>p.id),['a','b','c','d']);
 assert.deepEqual(profiles.filter(p=>p.searchable).map(p=>p.id),['a']);
 assert.ok(profiles.slice(1).every(p=>p.label.includes('read only')));
});
