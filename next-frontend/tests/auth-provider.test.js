import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('root mounts shared auth context without enabling network',()=>{assert.match(read('src/app/layout.js'),/<AuthProvider>\{children\}<\/AuthProvider>/);const s=read('src/features/auth/AuthProvider.jsx');assert.match(s,/createAuthLifecycle\(\)/);assert.match(s,/useSyncExternalStore\(controller.subscribe,controller.snapshot/);assert.match(s,/if\(!controller.snapshot\(\).passive\)/);});
test('mock overlay retains provider export and warning insertion',()=>{assert.match(read('mock-preview/AuthProvider.jsx'),/export function AuthProvider/);assert.ok(read('mock-preview/Start-MockPreview.ps1').includes('<body><AuthProvider>{children}</AuthProvider></body>'));});
test('controller subscription publishes stable snapshots and unsubscribes',async()=>{const c=createAuthLifecycle({mode:'fixture',fixtureFetch:()=>new Response(JSON.stringify({user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}}))});const snapshots=[];const stop=c.subscribe(()=>snapshots.push(c.snapshot()));await c.restore();assert.equal(snapshots[0].loading,true);assert.equal(snapshots.at(-1).data.user.id,'u');assert.equal(c.snapshot(),c.snapshot());stop();const count=snapshots.length;await c.restore();assert.equal(snapshots.length,count);c.dispose();});
