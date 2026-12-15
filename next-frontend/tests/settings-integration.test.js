import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
const base={startup:{companyName:'Old'},account:{name:'Founder'},bookingUrl:'',notificationPreferences:{}};
const p={startup:{companyName:'New'},account:{},notificationPreferences:{}};
async function fixture(fresh=base,ack={saved:true}){const calls=[];const c=createAuthLifecycle({mode:'fixture',fixtureFetch(url,o){calls.push(o.method);return new Response(JSON.stringify(url.pathname.endsWith('/auth/me')?{user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}}:o.method==='GET'?fresh:ack));}});await c.restore();return {c,calls,id:c.snapshot().data};}
test('settings fixture checks fresh changed fields and confirms targeted save',async()=>{const {c,calls,id}=await fixture();assert.deepEqual(await c.settingsAction(base,p,id),{saved:true});assert.deepEqual(calls,['GET','GET','PATCH']);c.dispose();});
test('settings rejects stale fields, stale identity and protected fields',async()=>{const {c,calls,id}=await fixture({...base,startup:{companyName:'Other'}});await assert.rejects(c.settingsAction(base,p,{}));await assert.rejects(c.settingsAction(base,p,id),/changed/);assert.deepEqual(calls,['GET','GET']);assert.throws(()=>assertEndpoint('/settings','PATCH',JSON.stringify({...p,startup:{setupComplete:true}})));c.dispose();});
test('settings rejects unconfirmed acknowledgement without replay',async()=>{const {c,calls,id}=await fixture(base,{});await assert.rejects(c.settingsAction(base,p,id),/unconfirmed/);assert.deepEqual(calls,['GET','GET','PATCH']);c.dispose();});
