import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleCriteria} from '../src/features/demo.mjs';
import {criteriaPayload} from '../src/features/icp/icp-api.js';
test('sample criteria are editable and use the normal approval input',()=>{
 const form=sampleCriteria();form.roles.pop();
 assert.equal(sampleCriteria().roles.length,3);
 assert.equal(criteriaPayload(form,{product:'Software',problemSolved:'Manual tracking'}).company_size,'11-50');
});

import {sampleEvidence} from '../src/features/demo.mjs';
import {submitSearch} from '../src/features/discovery/discoveryProfiles.mjs';
import {evidencePayload} from '../src/features/discovery/evidenceContract.mjs';
test('synthetic evidence preserves its source and uses the saved profile',()=>{
 const evidence=sampleEvidence({industries:['Technology'],geography:'India'});
 const {input}=evidencePayload('1',evidence);
 assert.equal(input.industry,'Technology');assert.match(input.description,/Synthetic demo/);
 assert.equal(input.sourceUrl,'https://example.invalid/synthetic');
});
test('demo requests ten with a separate 25 unit database ceiling',async()=>{
 const result=await submitSearch({id:'u',startupId:'s'},{id:'i',is_approved:true,approved_at:'v',updated_at:'v'},10,async body=>{
  assert.equal(body.requestedCount,10);return {icpId:'i',requestedCount:25,jobId:'j'};
 },{getItem(){},setItem(){}});
 assert.equal(result.jobId,'j');
});

test('unconfirmed requests retain exact workspace, quantity and provider page across reloads',async()=>{
 const entries=new Map(),storage={getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
 const profile={id:'i',is_approved:true,approved_at:'v',updated_at:'v'};
 const call=(size,submit)=>submitSearch({id:'u',startupId:'s'},profile,size,submit,storage);
 let first;
 await assert.rejects(call(10,async input=>{first=input;throw Error('lost acknowledgement');}));
 assert.equal(first.idempotencyKey[14],'8');
 for(const size of [25,50,100])await call(size,async input=>{
   assert.equal(input.requestedCount,size);assert.equal(input.idempotencyKey[14],'4');
   return {icpId:'i',jobId:'separate',requestedCount:size};
 });
 const recovered=await call(10,async input=>{
  assert.deepEqual(input,first);return {icpId:'i',requestedCount:25,jobId:'same'};
 });
 assert.equal(recovered.searchLimit,10);assert.equal(entries.size,0);
});

test('sample describes a hypothetical workflow without asserting verified facts',()=>{
 const sample=sampleEvidence({industries:['IT Services'],pain_points:'Coordinate outreach'});
 assert.match(sample.description,/Hypothetical/);
 assert.match(sample.description,/Coordinate outreach/);
 assert.match(sample.description,/not verified company facts/);
 assert.ok(sample.description.length<=1180);
});
