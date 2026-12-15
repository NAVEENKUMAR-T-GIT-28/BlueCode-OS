import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureServer} from '../api-fixture/server.mjs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
test('HTTP fixture authenticates actual controller and retires session on logout',async()=>{
 const server=createFixtureServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4199,'127.0.0.1',resolve);});
 let cookie='';const fetcher=async(url,o)=>{const headers=new Headers(o.headers);if(cookie)headers.set('Cookie',cookie);const r=await fetch(url,{...o,headers});const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return r;};
 const c=createAuthLifecycle({mode:'fixture',base:'http://127.0.0.1:4199/api',fixtureFetch:fetcher});
 try{await assert.rejects(c.restore());await assert.rejects(c.login('founder@example.invalid','wrong'));const identity=await c.login('founder@example.invalid','fixture-only-password');assert.equal(identity.user.role,'owner');assert.equal((await c.read('/subscriptions/current')).active,false);assert.equal((await c.read('/dashboard?view=founder')).counts.total,0);await assert.rejects(c.read('/dashboard'),/not implemented/);await c.logout();assert.equal(c.snapshot().data,undefined);await assert.rejects(c.restore());const r=await fetch('http://127.0.0.1:4199/api/health',{headers:{Origin:'https://example.invalid'}});assert.equal(r.status,403);}finally{c.dispose();await new Promise(resolve=>server.close(resolve));}
});
