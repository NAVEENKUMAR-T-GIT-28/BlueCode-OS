import test from 'node:test';
import assert from 'node:assert/strict';
import {invalidationFilter,captureInvalidation} from '../src/shared/query/invalidation.js';
const auth=()=>({data:{user:{role:'owner',id:'u',startupId:'s'}}});
test('invalidation matches exact resource boundaries and parameter variants',()=>{
 const f=invalidationFilter('evidence');
 for(const p of ['/prospects','/prospects?a=1','/prospects/123/intelligence'])assert.equal(f.predicate({queryKey:['founder-read',p]}),true);
 for(const p of ['/prospects-extra','/settings','/auth/me'])assert.equal(f.predicate({queryKey:['founder-read',p]}),false);
 assert.equal(f.predicate({queryKey:['other','/prospects']}),false);assert.equal(f.refetchType,'none');assert.throws(()=>invalidationFilter('constructor'));
});
test('only confirmed completion invalidates once',async()=>{
 const a=auth(),calls=[];const done=captureInvalidation({invalidateQueries:f=>calls.push(f)},a,()=>a,'settings');
 assert.equal(await done(false),false);assert.equal(await done(true),true);assert.equal(await done(true),false);assert.equal(calls.length,1);
});
test('replacement or passive session cannot invalidate',async()=>{
 const a=auth();let current=a;const client={invalidateQueries(){assert.fail('unexpected invalidation');}};
 const done=captureInvalidation(client,a,()=>current,'icp');current=auth();assert.equal(await done(true),false);
 assert.throws(()=>captureInvalidation(client,{...a,passive:true},()=>a,'icp'),/disabled/);
});
