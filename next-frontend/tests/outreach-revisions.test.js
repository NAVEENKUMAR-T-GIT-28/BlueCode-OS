import test from 'node:test';import assert from 'node:assert/strict';
import {revisionPayload,confirmRevision} from '../src/features/outreach/revision-policy.mjs';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
const id='12345678-1234-1234-1234-123456789abc',next='12345678-1234-1234-1234-123456789abd';
test('revision allowlist rejects provider actions and extra fields',()=>{for(const action of ['enqueue','regenerate'])assert.throws(()=>assertEndpoint('/outreach/revisions','POST',JSON.stringify({action,revisionId:id})));assert.throws(()=>assertEndpoint('/outreach/revisions','POST',JSON.stringify({action:'approve',revisionId:id,confirm:true})));assert.doesNotThrow(()=>assertEndpoint('/outreach/revisions','POST',JSON.stringify(revisionPayload('approve',id))));});
test('revision acknowledgement requires exact conversation and transition',()=>{const p=revisionPayload('edit',id,{subject:'Hi',body:'Hello'});assert.throws(()=>confirmRevision({id,revisionId:id,status:'draft'},id,p));assert.equal(confirmRevision({id,revisionId:next,status:'draft'},id,p).revisionId,next);assert.throws(()=>confirmRevision({id:next,revisionId:next,status:'draft'},id,p));});
