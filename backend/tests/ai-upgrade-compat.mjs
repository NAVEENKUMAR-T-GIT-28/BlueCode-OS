// Real 38 intents must cross the upgrade unchanged, even when v2 cannot resume them.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {seedDrafts} from './ai-outreach-applications.mjs';
import {ownershipReply} from './ai-claim-fixture.js';
import {draftEngine} from '../src/ai/runtime/outreach.js';
import {generateBatch} from '../src/modules/outreach/services/batches.js';

const [port,database,dataDir]=process.argv.slice(2);
const before=process.argv[5]==='before';
assert.ok(database==='compat_test' && /^\d+$/.test(port));
assert.match(dataDir, /[\\/]bc03-3a3-[a-f0-9]{32}[\\/]data$/);
const exec=promisify(execFile);
async function query(sql) {
  const {stdout}=await exec('psql',[
    '-X','-qAtw','-h','127.0.0.1','-p',port,'-d',database,'-U','bc03_local',
    '-v','ON_ERROR_STOP=1','-c',sql
  ],{windowsHide:true,timeout:30000});
  return stdout.trim();
}
assert.equal(resolve(await query('show data_directory')),resolve(dataDir));
assert.ok(['before','after'].includes(process.argv[5]));
assert.equal(await query(`select inet_server_addr()='127.0.0.1'::inet and bluecode_schema_version()=${before?38:39}`),'t');
const run=sql=>query('set role service_role; '+sql);
const literal=v=>v===null?'null':"'"+(typeof v==='object'?JSON.stringify(v):String(v)).replaceAll("'","''")+"'";

if(before){
 const {scope,user,key,targets,settings,items,plan,data}=await seedDrafts({query,run},5);
 const output={subject:'Legacy',body:'Hello',personalizationReason:'Fact',evidenceReferences:['company'],warnings:[],callToAction:'discovery_conversation'};
 // Capture the actual rendered prompt and schema. Checkpoint 0433887 hashed just this pair.
 for(const item of items){
   const input=item.input.context;
   const engine=draftEngine({rpc:async name=>({data:ownershipReply(name)})},input,{
     observability:{record:async()=>{}},provider:{name:'ollama',model:'fixture',generate:async({prompt,schema})=>{
       const legacy=createHash('sha256').update(JSON.stringify([prompt,schema])).digest('hex');
       assert.notEqual(legacy,item.requestHash);
       item.requestHash=legacy;
       return {provider:'ollama',model:'fixture',content:output,usage:{inputTokens:2,outputTokens:3}};
     }}});
   await engine.execute({workflowId:'outreach.generate',input,user,operationKey:'render-only'});
 }
 const batch=await data(plan(key,targets,settings,items));
 assert.equal(batch.registered,true);
 const receipt=literal({inputTokens:2,outputTokens:3,totalTokens:5,latencyMs:2});
 // applied, confirmed/unapplied, uncertain, claimed/undispatched, intent only
 for(const [i,item] of batch.items.slice(0,4).entries()){
   const op=literal(item.operationKey);
   const claim=await data(`claim_ai_execution(${scope},${op},'outreach.generate','1','fixture','${items[i].requestHash}',repeat('b',32))`);
   assert.equal(claim.status,'claimed');
   if(i===3)continue;
   const args=`${scope},${op},'${claim.token}'`;
   assert.equal(await run(`select dispatch_ai_execution(${args})`),'dispatching');
   if(i===2)assert.equal(await run(`select settle_claimed_ai(${args},'uncertain',${receipt})`),'settled');
   else assert.equal(await run(`select complete_ai_execution(${args},${receipt},${literal(output)})`),'settled');
   if(i===0)assert.equal((await data(`apply_outreach_application(${scope},'${item.applicationId}',${claim.executionId})`)).status,'draft');
 }
 console.log('PASS schema 38 five historical application states created');
}else{
 const rows=()=>query(`select json_agg(json_build_object('sid',a.startup_id,'actor',a.founder_id,'key',b.request_key,
   'evaluationId',a.evaluation_id,'contactId',a.contact_id,'hash',a.request_hash,'revision',a.effect_revision_id,
   'outcome',u.outcome,'dispatched',u.ai_dispatched_at is not null,'execution',u.id,'state',a.state)
   order by a.item_index) from ai_business_applications a join outreach_batches b on b.id=a.batch_id
   left join usage_events u on u.id=a.execution_id where b.requested_count=5`).then(JSON.parse);
 const prior=await rows();
 assert.deepEqual(prior.map(x=>x.outcome),['confirmed','confirmed','uncertain','pending',null]);
 assert.deepEqual(prior.map(x=>x.dispatched),[true,true,true,false,false]);
 const {sid,actor,key}=prior[0];
 const request={requestKey:key,selections:prior.map(({evaluationId,contactId})=>({evaluationId,contactId}))};
 const conflicts=[];
 const db={rpc:async(name,args)=>{
   assert.ok(['outreach_generation','apply_outreach_application','prepare_ai_application'].includes(name));
   const params=Object.entries(args).map(([k,v])=>k+'=>'+literal(v)).join(',');
   try{return {data:JSON.parse(await run(`select to_jsonb(${name}(${params}))`))};}
   catch(e){
     if(name==='prepare_ai_application'&&e.stderr.includes('Conflicting AI intent'))conflicts.push(args.request_hash);
     throw e;
   }
 }};
 let calls=0;
 const resume=()=>generateBatch(db,{startupId:sid,id:actor},request,{observability:{record:async()=>{}},
   provider:{name:'ollama',model:'fixture',generate:async()=>{calls++;throw Error('Unexpected dispatch');}}});
 const first=await resume();
 assert.deepEqual(first.items.map(x=>x.status),['draft','draft','pending','pending','pending']);
 assert.equal(first.items[0].revisionId,prior[0].revision);
 assert.ok(first.items[1].revisionId);
 assert.deepEqual(await resume(),first);
 assert.equal(calls,0);
 assert.equal(conflicts.length,4);
 assert.equal(new Set(conflicts).size,2);
 const current=await rows();
 prior[1].state='applied';
 prior[1].revision=first.items[1].revisionId;
 assert.deepEqual(current,prior);
 assert.equal(await query(`select count(*) from outreach_draft_revisions where startup_id='${sid}'`),'2');
 assert.equal(await query(`select count(*) from usage_events where startup_id='${sid}'`),'4');
 console.log('PASS R03 historical replay and provider-free application, uncertain held, two conflicting v2 plans fenced');
}
