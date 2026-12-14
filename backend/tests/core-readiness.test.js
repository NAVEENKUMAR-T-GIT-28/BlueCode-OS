import test from 'node:test';
import assert from 'node:assert/strict';
import {checkReadiness} from '../src/core/readiness.js';
const plans=[['trial',0,3,400,600],['starter',5000,1,200,300],['growth',10000,3,400,600],['pro',15000,10,800,1200]].map(([code,price_inr,max_icps,max_prospects,max_emails])=>({code,price_inr,max_icps,max_prospects,max_emails,max_dm_searches:({trial:200,starter:100,growth:200,pro:400})[code]}));
const db=(version,rows)=>({rpc:async()=>({data:version}),from:()=>({select:async()=>({data:rows})})});
test('customer DM limits cannot be replaced with the provider credit pool',async()=>{
 for(const plan of plans)await assert.rejects(checkReadiness(db(46,plans.map(p=>p===plan?{...p,max_dm_searches:50}:p))),{code:'DATABASE_SEED_INVALID'});
});
test('valid schema and catalog',()=>checkReadiness(db(46,plans)));
test('wrong schema',async()=>{for(const version of [21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,47])await assert.rejects(checkReadiness(db(version,plans)),{code:'DATABASE_SCHEMA_OUTDATED'});});
test('missing or duplicate plans',async()=>{await assert.rejects(checkReadiness(db(46,[])),{code:'DATABASE_SEED_INVALID'});await assert.rejects(checkReadiness(db(46,[plans[0],plans[0],plans[2],plans[3]])),{code:'DATABASE_SEED_INVALID'});});

test('rejects the historical Starter and Pro catalog drift independently',async()=>{
 for(const [code,patch] of [['starter',{max_prospects:210}],['pro',{max_emails:1210}]]){
   const changed=plans.map(plan=>plan.code===code?{...plan,...patch}:plan);
   await assert.rejects(checkReadiness(db(46,changed)),{code:'DATABASE_SEED_INVALID'});
 }
});
