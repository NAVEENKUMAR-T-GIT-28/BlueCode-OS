import test from 'node:test';
import assert from 'node:assert/strict';
import {signIn} from '../src/features/auth/sign-in.js';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {routeAccess} from '../src/features/auth/route-policy.js';
import {readFileSync} from 'node:fs';
test('sign in uses restored navigation and exact credentials',async()=>{
 for(const complete of [true,false]){
 const calls=[];const c=createAuthLifecycle({mode:'fixture',fixtureFetch:(url,o)=>{calls.push(url.pathname);if(o.method==='POST')assert.deepEqual(JSON.parse(o.body),{email:'a@example.invalid',password:'fixture123'});return new Response(JSON.stringify({user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:complete}}));}});
 assert.equal(await signIn(c.login,' A@example.invalid ','fixture123'),complete?'/dashboard':'/onboarding');assert.deepEqual(calls,['/api/auth/login','/api/auth/me']);c.dispose();}
});
test('passive and invalid credentials cannot sign in',async()=>{await assert.rejects(signIn(createAuthLifecycle().login,'a','password'),/disabled/);await assert.rejects(signIn(()=>assert.fail('dispatch'),'a','é'.repeat(37)),/Invalid/);await assert.rejects(signIn(async()=>({}),'a','password'),/Session unavailable/);});
test('confirmed logout redirects and login failure leaves form available',async()=>{const c=createAuthLifecycle({mode:'fixture',fixtureFetch:url=>new Response(JSON.stringify(url.pathname.endsWith('logout')?{loggedOut:true}:{user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}}))});await c.restore();await c.logout();assert.equal(routeAccess(c.snapshot(),'founder'),'/login');assert.equal(routeAccess({error:{status:503}},'login'),null);assert.equal(routeAccess({error:{status:503}},'founder'),'error');});
test('login page uses shared controller rather than legacy sign in post',()=>{const s=readFileSync(new URL('../src/features/auth/Login.jsx',import.meta.url),'utf8');assert.match(s,/await signIn\(login,/);assert.doesNotMatch(s,/post\('\/auth\/login'/);});
