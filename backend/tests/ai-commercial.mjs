import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function verifyCommercial({query,run,race,database}){
 const sid=randomUUID(),actor=randomUUID(),period=randomUUID(),who=`'${sid}','${actor}'`;
 await query(`insert into startups(id,company_name) values('${sid}','Finance fixture');
 insert into users(id,startup_id,name,email,password_hash) values('${actor}','${sid}','Finance','${actor}@example.invalid','unused');
 insert into subscriptions(id,startup_id,plan_code,ends_at) values('${period}','${sid}','trial',now()+interval '1 day');
 insert into ai_rate_cards values('synthetic','fixture','AAA',1000000,250000,2000000,2,'test',now()-interval '1 day',now()+interval '1 day',400,100,'ceil_paise');`);
 const claim=op=>`claim_priced_ai_execution(${who},'${op}','outreach.generate','1','fixture',repeat('a',64),repeat('b',32),'synthetic',400,100)`;
 const attempt=op=>`select ${claim(op)};`;
 const dispatch=async(op,token)=>assert.equal(await run(`select dispatch_ai_execution(${who},'${op}','${token}');`),'dispatching');
 await assert.rejects(run('select * from ai_rate_cards;'),/permission denied/);
 assert.equal(JSON.parse(await run(attempt('bad').replace('synthetic','absent'))).status,'unpriced');
 const winner=await race('C concurrent budget',attempt('a'),`select ${claim('b')}->>'status';`,['claimed','SERVICE_LIMIT_REACHED'],true);
 const ledger=op=>`from usage_events where startup_id='${sid}' and operation_key='${op}'`;
 assert.equal(await run(`select reserved_cost=1200 ${ledger('a')};`),'t');
 await dispatch('a',winner.token);
 const receipt=(i,o,c)=>"'"+JSON.stringify({inputTokens:i,outputTokens:o,totalTokens:i==null?null:i+o,cachedInputTokens:c,latencyMs:2})+"'";
 const fail=`select settle_claimed_ai(${who},'a','${winner.token}','failed',${receipt(10,2,6)});`;
 assert.equal(await run(fail),'settled');
 assert.equal(await run(fail),'duplicate');
 assert.equal(await run(`select cost_inr=19 and runtime_ai#>>'{pricing,version}'='synthetic' ${ledger('a')};`),'t');
 await assert.rejects(run(fail.replace('"cachedInputTokens":6','"cachedInputTokens":7')),/Receipt already settled/);
 await assert.rejects(run(`update usage_events set runtime_ai='{}' where id=${winner.executionId};`),/Immutable/);
 const second=JSON.parse(await run(attempt('b')));
 await dispatch('b',second.token);
 const pending=`select settle_claimed_ai(${who},'b','${second.token}','uncertain',${receipt(null,null,null)});`;
 assert.equal(await run(pending),'settled');
 assert.equal(JSON.parse(await run(attempt('held'))).status,'SERVICE_LIMIT_REACHED');
 await run(`update subscriptions set status='expired' where id='${period}';`);
 const complete=`select complete_ai_execution(${who},'b','${second.token}',${receipt(1000,20,0)},'{"fixture":true}');`;
 assert.equal(await run(complete),'settled');
 assert.equal(await run(complete),'duplicate');
 assert.equal(await run(`select cost_inr=2080 and cost_inr>reserved_cost and subscription_id='${period}' ${ledger('b')};`),'t');
 await run(`insert into subscriptions(startup_id,plan_code,status,ends_at) values('${sid}','growth','active',now()+interval '1 day');`);
 const third=JSON.parse(await run(attempt('unknown')));
 await dispatch('unknown',third.token);
 assert.equal(await run(`select settle_claimed_ai(${who},'unknown','${third.token}','failed',${receipt(null,null,null)});`),'settled');
 assert.equal(JSON.parse(await run(attempt('blocked'))).status,'SERVICE_LIMIT_REACHED');
 assert.doesNotMatch(await run(`select founder_allowance_usage(${who});`),/cost|pricing|rate|fx|exposure|api_cost_cap/i);
 console.log('PASS C',database,'cached failed usage, hold, late overrun, unknown cost, immutable rate and Founder redaction');
}

// Exercise the shared reservation boundary with real competing database sessions.
// Hunter and email use reserve_allowance; AI uses its priced claim RPC.
// Amounts are synthetic exposure fixtures, not approved provider prices.
export async function verifyCrossProviderBudget({query,run,race,database}){
 for(const [first,second] of [['hunter','ai'],['ai','hunter'],['email','ai'],['ai','email'],['hunter','email'],['email','hunter']]){
  const sid=randomUUID(),actor=randomUUID(),period=randomUUID(),who=`'${sid}','${actor}'`;
  await query(`insert into startups(id,company_name) values('${sid}','Shared cap fixture');
   insert into users(id,startup_id,name,email,password_hash) values('${actor}','${sid}','Fixture','${actor}@example.invalid','unused');
   insert into subscriptions(id,startup_id,plan_code,ends_at) values('${period}','${sid}','trial',now()+interval '1 day');`);
  const call=kind=>kind==='ai'
   ? `claim_priced_ai_execution(${who},'ai','outreach.generate','1','fixture',repeat('a',64),repeat('b',32),'synthetic',400,100)->>'status'`
   : `reserve_allowance(${who},'${kind}','${kind==='hunter'?'dm':'initial'}',1,1100)`;
  const select=kind=>`select ${call(kind)};`;
  await race(`DIS09B ${first} before ${second}`,select(first),select(second),[first==='ai'?'claimed':'reserved','SERVICE_LIMIT_REACHED']);
  const third=['hunter','ai','email'].find(k=>k!==first&&k!==second);
  assert.equal(await run(select(third)),'SERVICE_LIMIT_REACHED');
  assert.equal(await run(select(first)),'duplicate');
  assert.equal(await run(`select count(*)=1 and coalesce(sum(reserved_cost),0)=${first==='ai'?1200:1100}
   and bool_and(subscription_id='${period}' and outcome='pending' and operation_key='${first}')
   from usage_events where startup_id='${sid}';`),'t');
  assert.doesNotMatch(await run(`select founder_allowance_usage(${who});`),/cost|pricing|rate|fx|exposure|api_cost_cap/i);
 }
 console.log('PASS DIS09B',database,'six ordered cross-provider reservation races, third contender denied, duplicate and ledger invariants');
}
