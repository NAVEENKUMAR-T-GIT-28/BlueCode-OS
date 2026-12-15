import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
const form={founderName:'Founder',companyName:'Company',product:'Product',problemSolved:'Problem'};
const user={id:'u',startupId:'s',role:'owner'};
function fixture(saved=true){const calls=[];const c=createAuthLifecycle({mode:'fixture',fixtureFetch(url,opts){calls.push([url.pathname+url.search,opts.method,opts.body]);return new Response(JSON.stringify(opts.method==='PATCH'?{saved}:{user,navigation:{onboardingComplete:false}}));}});return {c,calls};}
test('startup uses exact founder projection and confirmed targeted payload',async()=>{const {c,calls}=fixture();const identity=await c.restore();assert.equal(await c.updateStartup(form,identity),true);assert.equal(calls[1][0],'/api/startup?view=founder');assert.equal(JSON.parse(calls[1][2]).startup.setupComplete,true);assert.throws(()=>assertEndpoint('/startup','PATCH'));c.dispose();});
test('startup rejects stale identity and invalid payload before dispatch',async()=>{const {c,calls}=fixture();const old=await c.restore();const current=await c.restore();await assert.rejects(c.updateStartup(form,old));await assert.rejects(c.updateStartup({...form,website:'ftp://example.com'},current));assert.equal(calls.length,2);c.dispose();});
test('startup requires acknowledgement and remains passive by default',async()=>{const {c}=fixture(false);const identity=await c.restore();await assert.rejects(c.updateStartup(form,identity),/unconfirmed/);c.dispose();await assert.rejects(createAuthLifecycle().updateStartup(form,identity),/disabled/);});
