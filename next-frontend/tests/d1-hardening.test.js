import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('trial mutation expiry clears identity without replay',async()=>{const calls=[];const c=createAuthLifecycle({mode:'fixture',fixtureFetch(url){calls.push(url.pathname);const p=url.pathname;return new Response(JSON.stringify(p.endsWith('/me')?{user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}}:p.endsWith('/current')?{active:false,trialEligible:true,trialOfferDismissed:false}:{error:'expired'}),{status:p.endsWith('/claim-trial')?401:200});}});await assert.rejects(c.trialAction('claim',await c.restore()),e=>e.status===401);assert.equal(c.snapshot().data,undefined);assert.equal(c.snapshot().error.status,401);assert.deepEqual(calls,['/api/auth/me','/api/subscriptions/current','/api/subscriptions/claim-trial']);c.dispose();});
test('query provider keys observer subtree by client generation',()=>{assert.match(read('src/shared/query/SessionQueryProvider.jsx'),/key=\{key\} client=\{client\}/);});
test('pricing refresh uses authenticated read capability and reports unconfirmed refresh',()=>{const s=read('src/features/subscriptions/PlansPricing.jsx');assert.match(s,/q.enabled===true/);assert.match(s,/refreshed.every\(Boolean\)/);assert.match(s,/disabled=\{!current.enabled\|\|busy\}/);});
