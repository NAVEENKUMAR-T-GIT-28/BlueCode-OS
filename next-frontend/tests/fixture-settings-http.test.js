import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureServer} from '../api-fixture/server.mjs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
test('HTTP fixture empty reads and settings persistence through actual controller',async()=>{
 const server=createFixtureServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4199,'127.0.0.1',resolve);});
 let cookie='';const fetcher=async(url,o)=>{const headers=new Headers(o.headers);if(cookie)headers.set('Cookie',cookie);const r=await fetch(url,{...o,headers});const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return r;};
 const c=createAuthLifecycle({mode:'fixture',base:'http://127.0.0.1:4199/api',fixtureFetch:fetcher});
 try{const id=await c.login('founder@example.invalid','fixture-only-password');for(const path of ['/icp/profiles','/prospects','/leads','/decision-makers','/subscriptions/history?page=1'])assert.deepEqual((await c.read(path)).items,[]);assert.equal((await c.read('/subscriptions/usage')).active,false);
 const base=await c.read('/settings');const p={startup:{companyName:'Synthetic Updated'},account:{},notificationPreferences:{}};assert.deepEqual(await c.settingsAction(base,p,id),{saved:true});assert.equal((await c.read('/settings')).startup.companyName,'Synthetic Updated');await assert.rejects(c.settingsAction(base,p,id),/changed/);
 const r=await fetcher('http://127.0.0.1:4199/api/settings',{method:'PATCH',headers:{'X-CSRF-Token':'bluecode-browser'},body:JSON.stringify({...p,startup:{setupComplete:true}})});assert.equal(r.status,400);await c.logout();await assert.rejects(c.read('/settings'));}finally{c.dispose();await new Promise(resolve=>server.close(resolve));}
});
