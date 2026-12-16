import test from 'node:test';
import assert from 'node:assert/strict';
import {createTransport} from '../src/shared/api/transport.js';
import {createSession} from '../src/shared/api/session.js';
const reply=(status=200,body={ok:true})=>new Response(JSON.stringify(body),{status});
const setup=fetcher=>{const session=createSession();return {session,api:createTransport({base:'http://localhost:4100/api/',fetcher,session})};};
test('cookie and CSRF contract, no bearer',async()=>{const {api}=setup((url,o)=>{assert.equal(url.pathname,'/api/auth/me');assert.equal(o.credentials,'include');assert.equal(o.headers.get('X-CSRF-Token'),'bluecode-browser');assert.equal(o.headers.has('Authorization'),false);return reply();});assert.deepEqual(await api('/auth/me?view=founder',{headers:{Authorization:'Bearer forbidden'}}),{ok:true});});
test('concurrent GETs share refresh',async()=>{let refresh=0,reads=0;const {api}=setup(async url=>{if(url.pathname.endsWith('/refresh')){refresh++;await new Promise(r=>setTimeout(r,10));return reply();}return reply(++reads<=2?401:200);});await Promise.all([api('/a'),api('/b')]);assert.equal(refresh,1);assert.equal(reads,4);});
test('mutation never automatically replayed',async()=>{let calls=0;const {api}=setup(()=>{calls++;return reply(401,{error:'Denied',code:'AUTH'});});await assert.rejects(api('/outreach',{method:'POST'}),{status:401,code:'AUTH'});assert.equal(calls,1);});
test('session change rejects outstanding response',async()=>{let resolve;const {api,session}=setup(()=>new Promise(r=>{resolve=r;}));const pending=api('/prospects');session.clear();resolve(reply());await assert.rejects(pending,/Session changed/);});
test('rejects external and escaping paths before dispatch',async()=>{const {api}=setup(()=>{throw Error('network');});for(const path of ['//evil.test','https://evil.test','/../private','/\\evil.test'])await assert.rejects(api(path),/Invalid API path/);});
test('failed refresh clears session',async()=>{const {api,session}=setup(()=>reply(401));await assert.rejects(api('/prospects'),{status:401});assert.equal(session.snapshot(),1);});
test('login does not refresh and successful login clears session',async()=>{let calls=0;const {api,session}=setup(()=>reply(++calls===1?401:200));await assert.rejects(api('/auth/login',{method:'POST'}),{status:401});await api('/auth/login',{method:'POST'});assert.equal(calls,2);assert.equal(session.snapshot(),1);});
test('abort during refresh prevents replay',async()=>{const controller=new AbortController();let calls=0;const {api}=setup(url=>{calls++;if(url.pathname.endsWith('/refresh')){controller.abort();return reply();}return reply(401);});await assert.rejects(api('/prospects',{signal:controller.signal}),{name:'AbortError'});assert.equal(calls,2);});

test('unauthorized read with unreachable refresh clears session and reports 401',async()=>{const {api,session}=setup(url=>{if(url.pathname.endsWith('/refresh'))throw Error('Network unavailable');return reply(401);});await assert.rejects(api('/auth/me?view=founder'),{status:401});assert.equal(session.snapshot(),1);});
