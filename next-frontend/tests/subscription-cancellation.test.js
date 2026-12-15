import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
const now=Date.now(), iso=n=>new Date(n).toISOString();
async function fixture(trial=false,wrong=false){
 const before={plan_code:trial?'trial':'starter',status:trial?'trialing':'active',started_at:iso(now-86400000),ends_at:iso(now+86400000),cancel_at_period_end:false,cancelled_at:null};
 const after={...before,cancelled_at:iso(now),...(trial?{status:'cancelled',ends_at:iso(now)}:{cancel_at_period_end:true})};
 let posted=false;const calls=[];
 const c=createAuthLifecycle({mode:'fixture',fixtureFetch(url,o){const p=url.pathname;calls.push(p);let r;if(p.endsWith('/me'))r={user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}};else if(p.endsWith('/cancel')){posted=true;r={subscription:after};}else if(p.endsWith('/history'))r={page:1,items:[{...(posted?after:before),id:posted&&wrong?'other':'sub'}]};else r={active:!posted||!trial,subscription:posted?after:before};return new Response(JSON.stringify(r));}});
 const identity=await c.restore();return {c,calls,identity,displayed:{active:true,subscription:before}};
}
test('paid and trial cancellation require matching history identity and post-read',async()=>{for(const trial of [false,true]){const {c,calls,identity,displayed}=await fixture(trial);assert.equal(await c.cancelSubscription(displayed,identity),true);assert.equal(calls.filter(p=>p.endsWith('/cancel')).length,1);assert.equal(calls.length,6);c.dispose();}});
test('replacement subscription and stale display reject without replay',async()=>{const {c,calls,identity,displayed}=await fixture(false,true);await assert.rejects(c.cancelSubscription({...displayed,subscription:{...displayed.subscription,plan_code:'growth'}},identity),/changed/);await assert.rejects(c.cancelSubscription(displayed,identity),/unconfirmed/);assert.equal(calls.filter(p=>p.endsWith('/cancel')).length,1);c.dispose();});
test('cancellation endpoint permits only empty explicit body and checkout stays locked',()=>{assert.doesNotThrow(()=>assertEndpoint('/subscriptions/cancel','POST','{}'));for(const body of [undefined,'{"id":"x"}'])assert.throws(()=>assertEndpoint('/subscriptions/cancel','POST',body));assert.throws(()=>assertEndpoint('/billing/checkout','POST','{}'));});
