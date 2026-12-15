import test from 'node:test';
import assert from 'node:assert/strict';
import {outreachPage,outreachRecord} from '../src/features/outreach/read-state.mjs';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
import {readFileSync} from 'node:fs';
test('outreach preserves zero and rejects unknown totals or mismatched conversation',()=>{assert.equal(outreachPage().total,null);assert.equal(outreachPage({outreach:[],total:0}).valid,true);assert.equal(outreachPage({outreach:[],total:null}).valid,false);assert.equal(outreachRecord({outreach:{id:'a'}},'b'),null);assert.equal(outreachRecord({outreach:{id:'a'}},'a').id,'a');});
test('outreach reads use scoped hooks and mutations stay locked',()=>{const s=readFileSync(new URL('../src/features/outreach/Outreach.jsx',import.meta.url),'utf8');assert.match(s,/const mailboxRequest=useFounderRead/);assert.match(s,/const detail=useFounderRead/);assert.match(s,/if \(!revisionWritable \|\| actionLock.current\) return/);for(const p of ['/outreach/generate','/outreach/revisions','/mail/auth/disconnect'])assert.throws(()=>assertEndpoint(p,'POST'));});
