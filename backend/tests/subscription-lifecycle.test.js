import test from 'node:test';
import assert from 'node:assert/strict';
import {activateConfirmedPeriod,subscriptionView} from '../src/modules/subscriptions/lifecycle.js';
test('expiry boundary and private reference',()=>{
 const row={status:'active',ends_at:'2026-12-13T00:00:00Z',payment_reference:'private',cancel_at_period_end:true};
 assert.equal(subscriptionView(row,Date.parse(row.ends_at)).status,'expired');
 assert.equal(subscriptionView(row,Date.parse(row.ends_at)-1).status,'active');
 assert.equal('payment_reference' in subscriptionView(row),false);
 assert.equal(row.status,'active');assert.equal(subscriptionView(null),null);
});
test('internal activation forwards confirmation and rejects invalid plan',async()=>{
 const input={startupId:'workspace',ownerId:'owner',planCode:'starter',paymentReference:'fixture:1'};
 const database={rpc:async(name,args)=>{assert.equal(name,'activate_paid_period');assert.deepEqual(args,{sid:'workspace',actor:'owner',paid_plan:'starter',payment_ref:'fixture:1'});return {data:{id:'period'}};}};
 assert.deepEqual(await activateConfirmedPeriod(database,input),{id:'period'});
 await assert.rejects(activateConfirmedPeriod(database,{...input,planCode:'trial'}),TypeError);
 await assert.rejects(activateConfirmedPeriod(database,{...input,paymentReference:''}),TypeError);
});

test('trial RPC composite cannot serialize internal subscription or accounting fields',()=>{
 const visible={id:'period',plan_code:'trial',status:'trialing',cancel_at_period_end:false};
 assert.deepEqual(subscriptionView({...visible,ai_token_limit:99,payment_reference:'private',
   api_cost_cap_inr:1,reserved_cost:2,runtime_ai:{pricing:{fx:9}}}),visible);
});
