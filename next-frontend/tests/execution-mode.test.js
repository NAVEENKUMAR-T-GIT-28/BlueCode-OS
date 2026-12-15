import test from 'node:test';
import assert from 'node:assert/strict';
import {executionMode,FIXTURE_API_BASE} from '../src/config/execution-mode.js';
import {createIntegrationClient} from '../src/shared/api/integration.js';
test('execution mode rejects implicit activation, passive transport and unapproved modes',()=>{
 assert.deepEqual(executionMode(),{mode:'passive',base:null});
 for(const mode of ['','live','restricted-local','mock-preview','api-fixture',null]) assert.throws(()=>executionMode({mode,fixtureFetch(){}}),/not authorized/);
 assert.throws(()=>executionMode({fixtureFetch(){}}),/Passive/);
 assert.throws(()=>executionMode({base:FIXTURE_API_BASE}),/Passive/);
 assert.throws(()=>executionMode({mode:'fixture',base:FIXTURE_API_BASE}),/not authorized/);
});
test('explicit fixture port uses injected transport and never retries a different origin',async()=>{
 const calls=[];
 const {api}=createIntegrationClient({mode:'fixture',base:FIXTURE_API_BASE,fixtureFetch(url){calls.push(url.href);throw Error('fixture offline');}});
 await assert.rejects(api('/dashboard'),/fixture offline/);
 await assert.rejects(api('/prospects/discover',{method:'POST'}),/not authorized/);
 assert.deepEqual(calls,[FIXTURE_API_BASE+'/dashboard']);
 for(const base of ['http://localhost:4199/api','http://127.0.0.1:4198/api','https://127.0.0.1:4199/api']) assert.throws(()=>executionMode({mode:'fixture',base,fixtureFetch(){}}),/Unexpected/);
});

test('mixed execution transports fail closed',()=>{
 for(const extra of [{localFetch(){}},{authorization:'read-only-local-test'}]){
  assert.throws(()=>executionMode(extra),/Passive/);
  assert.throws(()=>executionMode({mode:'fixture',fixtureFetch(){},...extra}),/not authorized/);
 }
});
