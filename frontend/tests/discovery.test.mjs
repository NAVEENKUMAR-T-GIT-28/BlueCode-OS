import test from 'node:test';
import assert from 'node:assert/strict';
import {canFindDecisionMakers,companyFitFields,discoveryProfiles,submitSearch} from '../src/lib/discoveryProfiles.mjs';

const account={id:crypto.randomUUID(),startupId:crypto.randomUUID()};
const profile={id:crypto.randomUUID(),is_approved:true,approved_at:'v1',updated_at:'v1',name:'Private'};
const session=()=>{
 const data=new Map();
 return {getItem:key=>data.get(key),setItem:(k,v)=>data.set(k,v),removeItem:key=>data.delete(key)};
};
test('historical profiles remain browsable but cannot initiate discovery',async()=>{
 const stale={...profile,updated_at:'v2'};
 assert.deepEqual(discoveryProfiles([stale,profile]).map(p=>p.searchable),[false,true]);
 for(const [p,n] of [[stale,25],[null,25],[profile,0],[profile,'25'],[profile,101]])
   await assert.rejects(submitSearch(account,p,n,assert.fail,session()),/approved ICP/);
});
test('explicit retry after reload reuses one exact request and success clears it',async()=>{
 const storage=session(),calls=[];
 const send=async body=>{
   calls.push(body);
   if(calls.length===1)throw Error('lost');
   return {jobId:crypto.randomUUID(),icpId:body.icpId,requestedCount:body.batchSize};
 };
 await assert.rejects(submitSearch(account,profile,25,send,storage),/lost/);
 await submitSearch({...account},{...profile},25,send,storage);
 assert.deepEqual(calls[0],calls[1]);
 assert.deepEqual(Object.keys(calls[0]).sort(),['batchSize','icpId','idempotencyKey']);
 await submitSearch(account,profile,25,send,storage);
 assert.notEqual(calls[1].idempotencyKey,calls[2].idempotencyKey);
});
test('ambiguous search never crosses Founder, workspace, selection, revision or quantity',async()=>{
 const storage=session(),keys=new Set();
 for(const [a,p,n] of [[account,profile,25],[{...account,id:'other'},profile,25],
   [{...account,startupId:'other'},profile,25],[account,{...profile,id:'other'},25],
   [account,{...profile,approved_at:'v2',updated_at:'v2'},25],[account,profile,50],[account,profile,100]])
   await assert.rejects(submitSearch(a,p,n,body=>{keys.add(body.idempotencyKey);return null;},storage),/unconfirmed/);
 assert.equal(keys.size,7);
});

test('fit evidence separates saved details from missing fields and search criteria',()=>{
 const fields=companyFitFields({industry:null,location:'  ',company_size:undefined,
   company_type:null,description:'  Saved description  ',criteria:{industry:'filter only'}});
 assert.deepEqual(fields.filter(f=>!f.value).map(f=>f.label),
   ['Industry','Location','Employee range','Company type']);
 assert.equal(fields[4].value,'Saved description');
 assert.equal(companyFitFields({}).filter(f=>!f.value).length,5);
});

import {fitOffering} from '../src/lib/profileFields.js';
test('offering guidance matches the fit input limit',()=>{
 const profile={product:' a ',problemSolved:'x'.repeat(598)};
 assert.deepEqual(fitOffering(profile),{count:600,error:''});
 assert.ok(fitOffering({...profile,product:'ab'}).error);
 assert.ok(fitOffering({...profile,product:''}).error);
});

test('Domain Search requires a current qualified evaluation on the authorized domain',()=>{
 const row={current_revision:true,status:'qualified',domain:'PodiumSys.com',evaluation_id:crypto.randomUUID()};
 const grant={domainSearch:'ready',dmDomain:'podiumsys.com'};
 assert.equal(canFindDecisionMakers(row,grant),true);
 for(const change of [{current_revision:false},{status:'insufficient_data'},{evaluation_id:null},{domain:'other.example'}])
   assert.equal(canFindDecisionMakers({...row,...change},grant),false);
 for(const domainSearch of ['pricing_locked','used','locked',undefined])
   assert.equal(canFindDecisionMakers(row,{...grant,domainSearch}),false);
});
