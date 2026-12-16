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

import {readFileSync} from 'node:fs';
import {sampleStartup} from '../src/features/onboarding/sampleStartup.js';
import {validatedStartupPayload} from '../src/features/onboarding/startup-api.js';
import {industries,sizes,countries} from '../src/shared/validation/profileFields.js';

test('startup sample preserves identity, has valid options and stays editable until explicit save',async()=>{
 const original=Object.freeze({founderName:'A Founder',contactEmail:'owner@example.org',mobileNumber:'+91 9876543210',customIndustry:'Old'});
 const sample=sampleStartup(original);
 for(const key of ['founderName','contactEmail','mobileNumber'])assert.equal(sample[key],original[key]);
 assert.ok(industries.includes(sample.industry)&&sizes.includes(sample.companySize)&&countries.includes(sample.country));
 assert.equal(sample.customIndustry,'');
 for(const key of ['companyName','designation','website','businessAddress','product','problemSolved'])assert.ok(sample[key].trim());
 assert.equal(validatedStartupPayload(sample).startup.setupComplete,true);
 const {c,calls}=fixture();
 const identity=await c.restore();
 sample.companyName='Edited business';
 assert.equal(calls.length,1);
 await c.updateStartup(sample,identity);
 assert.equal(calls[1][0],'/api/startup?view=founder');
 assert.equal(JSON.parse(calls[1][2]).startup.companyName,'Edited business');
 c.dispose();
});

test('startup autofill is live-development only and never submits the form',()=>{
 const source=readFileSync(new URL('../src/features/onboarding/StartupSetup.jsx',import.meta.url),'utf8');
 assert.match(source,/liveApiEnabled && typeof auth.updateStartup==="function" &&\s*<button type="button"[^>]+onClick=\{\(\)=>\{setForm\(sampleStartup\);setFileError\(""\);\}\}>Fill Sample Data/);
});
