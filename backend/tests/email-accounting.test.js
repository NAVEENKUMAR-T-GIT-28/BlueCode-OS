import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emailAccounting} from '../src/modules/subscriptions/email.js';

test('email claims bind the actor and revision and preserve unknown cost',async()=>{
 const calls=[];
 const db={rpc:async(name,args)=>{
  assert.equal(name,'email_accounting');
  calls.push(args);
  return {data:({reserve:'reserved',claim:'claimed',confirmed:'settled'})[args.action]};
 }};
 const account=emailAccounting(db,{id:'owner',startupId:'tenant'},'revision');
 await account.reserve(1);
 const claim=await account.claim();
 await account.accepted(claim,{id:'provider',threadId:'thread'});
 assert.equal(calls[2].details.claim,calls[1].details.claim);
 assert.equal(calls[2].details.cost,undefined);
 assert.ok(calls.every(c=>c.sid==='tenant'&&c.actor==='owner'&&c.revision_id==='revision'));
});
test('duplicate, uncertain and missing acknowledgements never authorize dispatch',async()=>{
 for(const result of [{data:'duplicate'},{data:'busy'},{data:'uncertain'},{error:true},{data:null}]){
  let attempts=0;
  const account=emailAccounting({rpc:async()=>{attempts++;return result;}},{},'revision');
  await assert.rejects(account.claim());
  assert.equal(attempts,1);
 }
});
