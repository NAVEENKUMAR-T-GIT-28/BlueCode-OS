import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveryProfiles,submitSearch} from '../src/lib/discoveryProfiles.mjs';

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
