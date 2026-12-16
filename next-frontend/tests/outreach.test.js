import {webcrypto} from "node:crypto";
if(!globalThis.crypto) globalThis.crypto=webcrypto;
import test from 'node:test';
import assert from 'node:assert/strict';
import {draftRequest,terminalBatch,hasExactApproval} from '../src/features/outreach/outreachRequest.mjs';
test('existing recovery key survives reload and stale completion cannot erase a newer request',async()=>{
 const map=new Map();const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const identity=[[{evaluationId:'evaluation',contactId:'contact'}],'private instructions'];
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity)));
 const key='bluecode:draft:'+Array.from(new Uint8Array(digest)).join('.');
 const old=crypto.randomUUID();map.set(key,old);
 const a=await draftRequest(identity,storage),b=await draftRequest(identity,storage);
 assert.equal(a.id,old);assert.equal(b.id,old);a.complete();
 const c=await draftRequest(identity,storage);assert.notEqual(c.id,old);b.complete();assert.equal(map.get(key),c.id);
 assert.equal(map.size,1);assert(!JSON.stringify([...map]).includes('private instructions'));
});
test('only complete terminal acknowledgements release recovery identity',()=>{
 const draft={status:'draft',id:'draft',revisionId:'revision'};
 const batch={batchId:'batch',status:'completed',items:[draft]};
 assert(terminalBatch(batch,1));
 assert(terminalBatch({...batch,status:'partial',items:[draft,{status:'generation_failed'}]},2));
 for(const value of [null,{}, {...batch,batchId:null},{...batch,items:[]},{...batch,status:'generating'},{...batch,items:[{status:'blocked'}]},{...batch,items:[{status:'pending'}]},{...batch,items:[{status:'draft',id:'draft'}]}])assert.equal(terminalBatch(value,1),false);
});

test('send requires the current initial revision approval, not just an approved status',()=>{
 const record={status:'approved',approved_at:'2026-12-13T12:00:00Z'};
 const revision={id:'revision',stage:0,approved_at:record.approved_at};
 assert(hasExactApproval(record,revision));
 for(const r of [null,{...revision,approved_at:null},{...revision,approved_at:'older'},{...revision,stage:1},{...revision,id:null}])assert.equal(hasExactApproval(record,r),false);
 assert.equal(hasExactApproval({...record,status:'draft'},revision),false);
 assert.equal(hasExactApproval({...record,approved_at:null},revision),false);
});

import {selectedRecipient} from '../src/features/outreach/outreachRequest.mjs';
test('contact navigation requires the current exact projection and a deliverable address',()=>{
 const params=new URLSearchParams({contactId:'c',prospectId:'p',icpId:'i',evaluationId:'e'});
 const row={id:'p',icp_id:'i',evaluation_id:'e',current_revision:true,status:'qualified',contacts:[{id:'c',email:'owner@example.invalid'}]};
 assert.deepEqual(selectedRecipient(row,params),{contactId:'c',evaluationId:'e'});
 for(const change of [{id:'other'},{icp_id:'other'},{evaluation_id:'other'},{status:'insufficient_data'},{current_revision:false},{contacts:[]},{contacts:[{id:'c'}]}])
   assert.equal(selectedRecipient({...row,...change},params),null);
});

import {post,startGmailConnection,disconnectGmail} from '../src/features/outreach/outreach-api.js';
test('outreach and Gmail operations fail closed',async()=>{
 await assert.rejects(post('/outreach/generate',{}),/disabled/);
 await assert.rejects(startGmailConnection(),/disabled/);
 await assert.rejects(disconnectGmail(),/disabled/);
});

import {matchesControlledRecipient} from '../src/features/outreach/outreachRequest.mjs';
import {readFileSync} from 'node:fs';

test('controlled authorization cannot move between contacts, addresses or evaluations',()=>{
 const saved={recipientId:'c',address:'controlled@example.invalid',status:'completed',evaluation:{id:'e',status:'qualified'}};
 assert.equal(matchesControlledRecipient(saved,'c',saved.address,'e'),true);
 for(const [contact,address,evaluation] of [['other',saved.address,'e'],['c','new@example.invalid','e'],['c',saved.address,'other'],['c',saved.address,null]])
   assert.equal(matchesControlledRecipient(saved,contact,address,evaluation),false);
 for(const result of [null,{...saved,status:'qualifying'},{...saved,evaluation:{id:'e',status:'insufficient_data'}}])
   assert.equal(matchesControlledRecipient(result,'c',saved.address,'e'),false);
});

test('conversation recovery never freezes or overwrites the new recipient form',()=>{
 const jsx=readFileSync(new URL('../src/features/outreach/Outreach.jsx',import.meta.url),'utf8');
 const recovery=jsx.slice(jsx.indexOf('// Conversation authorization is independent'),jsx.indexOf('if(!pendingSelection)'));
 assert.match(recovery,/statusOnly:true/);
 assert.match(recovery,/setRestoredRecipient\(\{key:recoveryKey,recipient:saved\}\)/);
 assert.match(recovery,/active=false/);
 assert.doesNotMatch(recovery,/set(?:Address|TestIcp|TestRole|Facts|FormRecipient)\(/);
 assert.match(jsx,/profile&&!formRecipient&&<fieldset disabled=\{savingRecipient\}/);
 assert.match(jsx,/onClick=\{newTestRecipient\}>New test recipient/);
 assert.match(jsx,/function newTestRecipient\(\)\{\s*setAddress\(''\);setFormRecipient\(null\);fillSample\(\)/);
 assert.match(jsx,/Fill sample evidence/);
 assert.match(jsx,/testRecipient=matchingFormRecipient\|\|\(recoveryKey&&restoredRecipient\?\.key===recoveryKey/);
 assert.match(jsx,/if\(savingRecipient\|\|formRecipient\|\|!profile\|\|!testRole\|\|!hasEvidence/);
});
