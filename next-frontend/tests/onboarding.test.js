import test from 'node:test';
import assert from 'node:assert/strict';
import {startupPayload,saveStartup} from '../src/features/onboarding/startup-api.js';
import {readFileSync} from 'node:fs';
const form={founderName:'Test Founder',companyName:'Test Company',product:'Product',problemSolved:'Problem',portfolioUrl:'ignored'};
test('startup payload uses targeted backend contract',()=>{const p=startupPayload(form);assert.equal(p.account.name,'Test Founder');assert.equal(p.startup.setupComplete,true);assert.equal(p.startup.companyName,'Test Company');assert.ok(!('portfolioUrl' in p.startup));});
test('startup validation rejects missing names and oversized offering',()=>{assert.throws(()=>startupPayload({...form,companyName:' '}));assert.throws(()=>startupPayload({...form,product:'x'.repeat(600)}));});
test('startup save remains passive',async()=>{await assert.rejects(saveStartup(startupPayload(form)),/disabled/);});
