import test from 'node:test';
import assert from 'node:assert/strict';
import {QueryClient} from '@tanstack/react-query';
import {cacheScope,queryDefaults,retireCache} from '../src/shared/query/session-cache.js';
import {readOptions} from '../src/shared/query/read-policy.js';
import {captureInvalidation} from '../src/shared/query/invalidation.js';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
const key=['founder-read','/dashboard'];
const client=()=>new QueryClient({defaultOptions:queryDefaults()});
const identity=(id)=>({user:{id,startupId:'s-'+id,role:'owner'},navigation:{onboardingComplete:true}});
const auth=(id)=>({data:identity(id),read:async()=>({id})});
test('runtime clients isolate identical keys and retire private data',async()=>{
 const a=client(),b=client();try{await a.fetchQuery(readOptions(auth('a'),'/dashboard'));assert.equal(b.getQueryData(key),undefined);await b.fetchQuery(readOptions(auth('b'),'/dashboard'));await retireCache(a);assert.equal(a.getQueryData(key),undefined);assert.deepEqual(b.getQueryData(key),{id:'b'});}finally{a.clear();b.clear();}
});
test('runtime retirement aborts in-flight read and ignores late completion',async()=>{
 const a=client();let release,signal;const gate=new Promise(r=>{release=r;});try{const pending=a.fetchQuery(readOptions({...auth('a'),read:async(_,o)=>{signal=o.signal;return gate;}},'/dashboard'));const rejected=assert.rejects(pending);assert.ok(signal);await retireCache(a);assert.equal(signal.aborted,true);release({private:true});await rejected;await Promise.resolve();assert.equal(a.getQueryData(key),undefined);}finally{release();a.clear();}
});
test('runtime invalidation marks only affected keys and rejects replacement session',async()=>{
 const a=client();let current=auth('a');try{const settings=['founder-read','/settings?view=founder'];a.setQueryData(settings,{ok:true});a.setQueryData(key,{ok:true});const complete=captureInvalidation(a,current,()=>current,'settings');assert.equal(await complete(true),true);assert.equal(a.getQueryState(settings).isInvalidated,true);assert.equal(a.getQueryState(key).isInvalidated,false);assert.equal(await complete(true),false);const late=captureInvalidation(a,current,()=>current,'startup');current=auth('b');assert.equal(await late(true),false);assert.equal(a.getQueryState(key).isInvalidated,false);}finally{a.clear();}
});
test('fixture logout and same-owner login replace scope and reject old read',async()=>{
 let release,started;const ready=new Promise(r=>{started=r;});const gate=new Promise(r=>{release=r;});const c=createAuthLifecycle({mode:'fixture',fixtureFetch:async(url)=>{const p=url.pathname;if(p.endsWith('/auth/me'))return new Response(JSON.stringify(identity('a')));if(p.endsWith('/auth/logout'))return new Response(JSON.stringify({loggedOut:true}));if(p.endsWith('/auth/login'))return new Response('{}');started();await gate;return new Response(JSON.stringify({private:true}));}});const a=client(),b=client();try{await c.restore();const before={...c.snapshot(),read:c.read};const pending=a.fetchQuery(readOptions(before,'/dashboard'));const rejected=assert.rejects(pending);await ready;await c.logout();await c.login('fixture@example.invalid','fixture');assert.notEqual(cacheScope(c.snapshot()),cacheScope(before));await retireCache(a);release();await rejected;assert.equal(a.getQueryData(key),undefined);assert.equal(b.getQueryData(key),undefined);}finally{release();a.clear();b.clear();c.dispose();}
});
test('catalog reads share a fresh cache while mutable reads revalidate',async()=>{
 const a=client();let calls=0;const owner={...auth('a'),read:async()=>++calls};try{
 const plans=readOptions(owner,'/subscriptions/plans');await Promise.all([a.fetchQuery(plans),a.fetchQuery(plans)]);await a.fetchQuery(plans);assert.equal(calls,1);
 const dashboard=readOptions(owner,'/dashboard');await a.fetchQuery(dashboard);await a.fetchQuery(dashboard);assert.equal(calls,3);
 await retireCache(a);assert.equal(a.getQueryData(plans.queryKey),undefined);
 }finally{a.clear();}
});
