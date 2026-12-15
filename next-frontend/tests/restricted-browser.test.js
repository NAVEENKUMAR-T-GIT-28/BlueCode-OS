import test from 'node:test';
import assert from 'node:assert/strict';
import {browserMode,restrictedBrowserOptions,restrictedCapabilities} from '../src/config/restricted-browser.js';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
test('restricted browser options pin origin and retain session-only transport',async()=>{
 const calls=[];const fetcher=async(url,opts)=>{calls.push([url.href,opts.method]);return new Response(JSON.stringify({user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}}));};
 for(const origin of ['http://localhost:5172','http://127.0.0.1:5173','https://127.0.0.1:5172'])assert.throws(()=>restrictedBrowserOptions(origin,fetcher));
 const c=createAuthLifecycle(restrictedBrowserOptions('http://127.0.0.1:5172',fetcher));
 await c.restore();assert.equal(c.snapshot().data.user.id,'u');assert.deepEqual(calls,[['http://127.0.0.1:4000/api/auth/me?view=founder','GET']]);c.dispose();
});
test('restricted capability projection removes all business and registration functions',()=>{
 const fn=()=>{};const value={passive:false,loading:false,data:{},error:null,read:fn,isCurrent:fn,refresh:fn,login:fn,logout:fn,register:fn,settingsAction:fn,trialAction:fn,icpAction:fn,discoveryAction:fn,outreachAction:fn,followupAction:fn,finishOnboarding:fn,updateStartup:fn,cancelSubscription:fn,unknownMutation:fn};
 const projected=restrictedCapabilities(value);assert.deepEqual(Object.keys(projected),['passive','loading','data','error','read','isCurrent','refresh','login','logout']);assert.equal(projected.read,fn);assert.ok(Object.isFrozen(projected));
});

test('restricted activation is explicit, development-only and mutually exclusive',()=>{
 assert.equal(browserMode({}),'passive');
 assert.equal(browserMode({fixture:'1',development:true}),'fixture');
 assert.equal(browserMode({restricted:'1',development:true}),'restricted-local');
 for(const options of [{fixture:'1'},{fixture:'yes'},{restricted:'1'},{restricted:'1',fixture:'1',development:true},{restricted:'yes'}])
  assert.throws(()=>browserMode(options));
});
