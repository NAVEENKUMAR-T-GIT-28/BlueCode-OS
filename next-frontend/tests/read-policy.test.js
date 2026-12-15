import test from 'node:test';
import assert from 'node:assert/strict';
import {readOptions} from '../src/shared/query/read-policy.js';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
const data={user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}};
test('disabled reads cannot dispatch even on manual refetch',()=>{const q=readOptions({passive:true,data,read(){throw Error('unexpected');}},'/dashboard');assert.equal(q.enabled,false);assert.throws(()=>q.queryFn({}),/disabled/);});
test('read options preserve path and cancellation signal',async()=>{const signal=new AbortController().signal;const q=readOptions({data,read:(p,o)=>[p,o.signal]},'/dashboard?view=founder');assert.equal(q.enabled,true);assert.deepEqual(await q.queryFn({signal}),['/dashboard?view=founder',signal]);assert.equal(readOptions({data,read(){}},'/auth/me').enabled,false);});
test('controller reads require identity and reject aborted responses',async()=>{const c=createAuthLifecycle({mode:'fixture',fixtureFetch:async(url)=>new Response(JSON.stringify(url.pathname.endsWith('/auth/me')?data:{ok:true}))});await assert.rejects(c.read('/dashboard'),/disabled/);await c.restore();assert.deepEqual(await c.read('/dashboard'),{ok:true});const a=new AbortController();a.abort();await assert.rejects(c.read('/dashboard',{signal:a.signal}));c.dispose();});
test('only the plan catalog has a short freshness window',()=>{const auth={data,read(){}};assert.equal(readOptions(auth,'/subscriptions/plans').staleTime,30_000);for(const path of ['/subscriptions/current','/subscriptions/usage','/icp/profiles','/dashboard?view=founder'])assert.equal(readOptions(auth,path).staleTime,0);});
