import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {dashboardView} from '../src/features/dashboard/dashboardView.js';
test('authenticated dashboard reads exact founder projection and preserves zero',async()=>{const calls=[];const c=createAuthLifecycle({mode:'fixture',fixtureFetch(url){calls.push(url.pathname+url.search);return new Response(JSON.stringify(url.pathname.endsWith('/me')?{user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}}:{counts:{total:0,highFit:0}}));}});await c.restore();const data=await c.read('/dashboard?view=founder');assert.equal(data.counts.total,0);assert.equal(dashboardView(data).high,0);assert.deepEqual(calls,['/api/auth/me?view=founder','/api/dashboard?view=founder']);c.dispose();});
test('dashboard and NBA use authenticated read capability for recovery and passive notice',()=>{for(const name of ['Dashboard','NextBestAction']){const s=readFileSync(new URL('../src/features/dashboard/'+name+'.jsx',import.meta.url),'utf8');assert.match(s,/readEnabled=request.enabled===true\|\|liveApiEnabled/);assert.match(s,/if\(readEnabled&&/);assert.match(s,/!readEnabled&&/);}});
