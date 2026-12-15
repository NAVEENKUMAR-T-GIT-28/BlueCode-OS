import test from 'node:test';
import assert from 'node:assert/strict';
import {founderDestination} from '../src/features/auth/route-policy.js';
import {post} from '../src/features/auth/auth-api.js';
test('passive shell does not imply authenticated session',()=>assert.equal(founderDestination({passive:true}),null));
test('unauthenticated and failed session fail closed',()=>{assert.equal(founderDestination({error:{status:401}}),'/login');assert.equal(founderDestination({error:{status:500}}),'error');assert.equal(founderDestination({data:{user:{}}}),'error');});
test('onboarding only when backend says incomplete',()=>{for(const complete of [true,false])assert.equal(founderDestination({data:{user:{id:'test'},navigation:{onboardingComplete:complete}}}),complete?null:'/onboarding');});
test('auth operations remain blocked',async()=>{for(const path of ['/auth/login','/auth/register','/auth/logout','/auth/forgot-password'])await assert.rejects(post(path,{}),/disabled/);});
