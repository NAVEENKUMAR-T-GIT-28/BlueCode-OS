import test from 'node:test';
import assert from 'node:assert/strict';
import {routeAccess} from '../src/features/auth/route-policy.js';
import {readFileSync} from 'node:fs';
const owner=complete=>({data:{user:{role:'owner',id:'u',startupId:'s'},navigation:{onboardingComplete:complete}}});
test('passive and public pages remain available',()=>{for(const a of ['founder','login','onboarding','public'])assert.equal(routeAccess({passive:true},a),null);assert.equal(routeAccess({error:{status:500}},'public'),null);});
test('pending and expired sessions never expose protected content',()=>{for(const a of ['founder','onboarding']){assert.equal(routeAccess({},a),'loading');assert.equal(routeAccess({loading:true,...owner(true)},a),'loading');assert.equal(routeAccess({error:{status:401}},a),'/login');assert.equal(routeAccess({error:{status:500}},a),'error');}});
test('owner navigation follows authoritative onboarding state',()=>{assert.equal(routeAccess(owner(true),'founder'),null);assert.equal(routeAccess(owner(false),'founder'),'/onboarding');assert.equal(routeAccess(owner(true),'onboarding'),'/dashboard');assert.equal(routeAccess(owner(false),'onboarding'),null);assert.equal(routeAccess(owner(true),'login'),'/dashboard');assert.equal(routeAccess(owner(false),'login'),'/onboarding');assert.equal(routeAccess({data:{user:{role:'admin'}}},'founder'),'error');});
test('layouts gate shell and tour and use fixed replacement navigation',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');assert.match(read('src/app/(founder)/layout.js'),/<RouteGate area="founder"><><FounderShell>/);assert.match(read('src/app/(public)/layout.js'),/<RouteGate area="public">/);assert.match(read('src/features/auth/RouteGate.jsx'),/router.replace\(destination\)/);});
