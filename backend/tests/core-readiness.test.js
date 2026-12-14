import test from 'node:test';
import assert from 'node:assert/strict';
import {checkReadiness} from '../src/core/readiness.js';
const plans=[['trial',0,3,400,600],['starter',5000,1,200,300],['growth',10000,3,400,600],['pro',15000,10,800,1200]].map(([code,price_inr,max_icps,max_prospects,max_emails])=>({code,price_inr,max_icps,max_prospects,max_emails}));
const db=(version,rows)=>({rpc:async()=>({data:version}),from:()=>({select:async()=>({data:rows})})});
test('valid schema and catalog',()=>checkReadiness(db(42,plans)));
test('wrong schema',async()=>{for(const version of [21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,43])await assert.rejects(checkReadiness(db(version,plans)),{code:'DATABASE_SCHEMA_OUTDATED'});});
test('missing or duplicate plans',async()=>{await assert.rejects(checkReadiness(db(42,[])),{code:'DATABASE_SEED_INVALID'});await assert.rejects(checkReadiness(db(42,[plans[0],plans[0],plans[2],plans[3]])),{code:'DATABASE_SEED_INVALID'});});

test('rejects the historical Starter and Pro catalog drift independently',async()=>{
 for(const [code,patch] of [['starter',{max_prospects:210}],['pro',{max_emails:1210}]]){
   const changed=plans.map(plan=>plan.code===code?{...plan,...patch}:plan);
   await assert.rejects(checkReadiness(db(42,changed)),{code:'DATABASE_SEED_INVALID'});
 }
});
