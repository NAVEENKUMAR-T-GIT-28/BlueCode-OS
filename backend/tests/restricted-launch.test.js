import test from 'node:test';
import assert from 'node:assert/strict';
import {smoke,childEnv,restReady} from '../scripts/restricted-launch.mjs';
function fixture(){const events=[];return {events,allocate:async()=>({cleanup:()=>events.push('cleanup')}),ready:async()=>events.push('ready'),launch:()=>({stop:async()=>events.push('stop')}),check:async()=>events.push('check')};}
test('child environment excludes inherited credentials and node options',()=>{assert.deepEqual(childEnv({PATH:'x',NODE_OPTIONS:'bad',SUPABASE_URL:'hosted',GOOGLE_CLIENT_SECRET:'bad'},'a'.repeat(64)),{PATH:'x',BC_RESTRICTED_CHILD:'1',BC_RESTRICTED_REST_SECRET:'a'.repeat(64)});assert.throws(()=>childEnv({},'bad'));});
test('smoke orders readiness and cleanup',async()=>{const f=fixture();await smoke(f);assert.deepEqual(f.events,['ready','check','stop','cleanup']);});
test('failed readiness never starts child',async()=>{const f=fixture();await assert.rejects(smoke({...f,ready:async()=>{throw Error('not ready');}}),/not ready/);assert.deepEqual(f.events,['cleanup']);});
test('failed API verification stops child and cleans database',async()=>{const f=fixture();await assert.rejects(smoke({...f,check:async()=>{throw Error('denial failed');}}),/denial failed/);assert.deepEqual(f.events,['ready','stop','cleanup']);});
test('aborted provisioning cleans owned resources before child start',async()=>{const f=fixture(),c=new AbortController();await assert.rejects(smoke({...f,signal:c.signal,allocate:async()=>{const db=await f.allocate();c.abort();return db;}}));assert.deepEqual(f.events,['cleanup']);});

test('REST diagnostics report bounded status and container state without secrets',async()=>{await assert.rejects(restReady({rest:'a'.repeat(64),restSecret:'b'.repeat(64)},undefined,{attempts:1,pause:async()=>{},send:async()=>new Response(JSON.stringify({code:'PGRST202',message:'secret'}),{status:404}),run:()=> 'running 0'}),/HTTP 404 code PGRST202; container running 0/);});
test('REST readiness requires exact schema and reports transport failures',async()=>{const db={restSecret:'b'.repeat(64)};await restReady(db,undefined,{attempts:1,pause:async()=>{},send:async()=>new Response('46')});await assert.rejects(restReady(db,undefined,{attempts:1,pause:async()=>{},send:async()=>{throw Object.assign(Error('secret'),{cause:{code:'ECONNREFUSED'}});}}),/ECONNREFUSED; container unknown/);});
