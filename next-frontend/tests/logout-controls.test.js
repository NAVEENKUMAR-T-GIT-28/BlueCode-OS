import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {routeAccess} from '../src/features/auth/route-policy.js';
const founder={user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
test('unconfirmed logout locks recovery until confirmed retry',async()=>{let attempts=0;const c=createAuthLifecycle({mode:'fixture',fixtureFetch:url=>url.pathname.endsWith('logout')?++attempts===1?json({},401):json({loggedOut:true}):json(founder)});await c.restore();await assert.rejects(c.logout());assert.equal(routeAccess(c.snapshot(),'founder'),'error');await assert.rejects(c.restore(),/Retry logout/);assert.equal(c.snapshot().data,undefined);await c.logout();assert.equal(routeAccess(c.snapshot(),'founder'),'/login');c.dispose();});
test('both shell controls use shared logout and gate offers retry',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const s=read('src/components/founder-shell.jsx');assert.equal((s.match(/onClick=\{logout\}/g)||[]).length,2);assert.match(s,/await auth.logout\(\)/);assert.match(read('src/features/auth/RouteGate.jsx'),/Retry logout/);});
