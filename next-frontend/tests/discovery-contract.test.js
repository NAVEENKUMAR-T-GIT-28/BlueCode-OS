import test from 'node:test';
import assert from 'node:assert/strict';
import {submitSearch} from '../src/features/discovery/discoveryProfiles.mjs';
const account={id:'founder',startupId:'startup'};
const profile={id:'icp',is_approved:true,approved_at:'revision',updated_at:'revision'};
function storage(){const values=new Map();return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};}
test('discovery sends requestedCount and retains identity after unconfirmed response',async()=>{
 const store=storage();let first;
 await assert.rejects(submitSearch(account,profile,25,async payload=>{first=payload;throw Error('network');},store),/network/);
 assert.deepEqual(Object.keys(first).sort(),['icpId','idempotencyKey','requestedCount']);
 assert.equal(first.requestedCount,25);
 await assert.rejects(submitSearch(account,profile,25,async payload=>{assert.deepEqual(payload,first);return {jobId:'job',icpId:'other',requestedCount:25};},store),/unconfirmed/);
 await submitSearch(account,profile,25,async payload=>{assert.deepEqual(payload,first);return {jobId:'job',icpId:'icp',requestedCount:25};},store);
 await submitSearch(account,profile,25,async payload=>{assert.notEqual(payload.idempotencyKey,first.idempotencyKey);return {jobId:'next',icpId:'icp',requestedCount:25};},store);
});
test('discovery rejects unapproved revision before dispatch',async()=>{
 await assert.rejects(submitSearch(account,{...profile,updated_at:'changed'},25,()=>assert.fail('dispatch'),storage()),/approved ICP/);
});
