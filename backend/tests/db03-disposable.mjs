// Invoked only by the local PostgREST harness after the two-Founder browser flow.
import assert from 'node:assert/strict';
import {db} from '../src/infrastructure/database/supabase.js';
import {seedDemoWorkspace} from '../src/modules/workspace/services/demoSeed.js';
import {reserveUsage,settleUsage} from '../src/shared/usageOperation.js';
assert.equal(new URL(process.env.SUPABASE_URL).hostname,'127.0.0.1');
assert.equal(process.env.NODE_ENV,'test');
const {data:startup}=await db.from('startups').insert({company_name:'DB03 synthetic'}).select('id').single().throwOnError();
const sid=startup.id;
const {prospectId,contactId}=await seedDemoWorkspace(sid);
const {data:draft}=await db.from('outreach').insert({startup_id:sid,prospect_id:prospectId,decision_maker_id:contactId}).select('id').single().throwOnError();
await db.from('outreach_replies').insert({startup_id:sid,outreach_id:draft.id,body:'Synthetic'}).throwOnError();
await db.from('mail_messages').insert({startup_id:sid,outreach_id:draft.id,request_key:'outreach:'+draft.id,sender:'test',recipient:'test',subject:'Synthetic',submission:'SUBMITTED'}).throwOnError();
assert.deepEqual(await seedDemoWorkspace(sid),{prospectId,contactId,seeded:false});
for (const [table,expected] of Object.entries({prospects:1,decision_makers:1,prospect_signals:0,usage_events:0,outreach:1,outreach_replies:1,mail_messages:1})) {
 const {count}=await db.from(table).select('*',{head:true,count:'exact'}).eq('startup_id',sid).throwOnError();
 assert.equal(count,expected,table);
}
const {data:prospect}=await db.from('prospects').select('company,icp_fit_score').eq('id',prospectId).single().throwOnError();
assert.deepEqual(prospect,{company:'BlueCode Mail Test Labs',icp_fit_score:95});
const op={startupId:sid,userId:null,kind:'ai_evaluation',key:'evaluate:synthetic'};
let providerCalls=0;
const mockProvider=()=>{providerCalls++;return {outcome:'confirmed',units:1,costInr:0};};
await Promise.all(Array.from({length:5},async()=>{
 const reservation=await reserveUsage(op);
 if(reservation.dispatch) {
  const receipt=mockProvider();
  // Simulate a rejected settlement after provider success. Replay the receipt only.
  await assert.rejects(settleUsage({...op,...receipt,costInr:-1}));
  assert.equal((await reserveUsage(op)).dispatch,false);
  await settleUsage({...op,outcome:'uncertain',units:0});
  await settleUsage({...op,...receipt});
 }
}));
assert.equal(providerCalls,1);
await settleUsage({...op,outcome:'confirmed',units:1,costInr:0});
await assert.rejects(settleUsage({...op,outcome:'failed',units:0}));
for (const [key,outcome,costInr] of [['paid-failure','failed',1.25],['ambiguous','uncertain',null],['unbilled','confirmed',null],['unresolved','pending',null]]) {
 await reserveUsage({...op,key});
 if(outcome!=='pending') await settleUsage({...op,key,outcome,units:outcome==='confirmed'?1:0,costInr});
}
const {data:logs}=await db.from('usage_accounting').select('operation_key,units,outcome,cost_inr').eq('startup_id',sid).throwOnError();
assert.equal(logs.length,5);
assert.equal(logs.reduce((a,v)=>a+v.units,0),2);
assert.equal(logs.find(r=>r.operation_key===op.key).cost_inr,0);
assert.equal(logs.find(r=>r.operation_key==='unbilled').cost_inr,null);
const range={since_at:'2000-01-01T00:00:00Z',until_at:'2100-01-01T00:00:00Z'};
const {data:totals}=await db.rpc('admin_metrics',{section:'workspace',tenant:sid,...range}).throwOnError();
assert.equal(totals.recorded_ai_operations,2);
assert.equal(totals.recorded_cost_inr,1.25);
assert.equal(totals.allowance_usage.initialEmails,1);
console.log('Seed repeat, history preservation, concurrent reservations, mock-provider settlement/reconciliation, failure costs and workspace totals passed.');
