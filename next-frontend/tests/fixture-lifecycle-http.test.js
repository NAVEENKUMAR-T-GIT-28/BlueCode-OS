import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureServer} from '../api-fixture/server.mjs';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
test('HTTP trial and ICP revision lifecycle through actual controller',async()=>{
 const server=createFixtureServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4199,'127.0.0.1',resolve);});
 let cookie='';const fetcher=async(url,o)=>{const headers=new Headers(o.headers);if(cookie)headers.set('Cookie',cookie);const r=await fetch(url,{...o,headers});const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return r;};
 const c=createAuthLifecycle({mode:'fixture',base:'http://127.0.0.1:4199/api',fixtureFetch:fetcher});
 try{const id=await c.login('founder@example.invalid','fixture-only-password');const criteria={name:'Synthetic ICP',industries:['Technology'],roles:['CEO'],company_size:'11-50',target_company_types:'privately held',geography:'India',pain_points:'Problem'};
 await assert.rejects(c.icpAction('save',true,null,criteria,id),/capacity/);assert.equal(await c.trialAction('claim',id),true);await assert.rejects(c.trialAction('claim',id));
 const row=await c.icpAction('save',true,null,criteria,id);const updated=await c.icpAction('save',true,row,{...criteria,name:'Updated'},id);assert.notEqual(row.updated_at,updated.updated_at);await assert.rejects(c.icpAction('approve',true,row,null,id),/revision/);const approved=await c.icpAction('approve',true,updated,null,id);assert.equal(approved.is_approved,true);assert.equal((await c.read('/icp/profiles')).items[0].name,'Updated');
 assert.equal(await c.cancelSubscription(await c.read('/subscriptions/current'),id),true);assert.equal((await c.read('/subscriptions/current')).active,false);await assert.rejects(c.trialAction('claim',id));await c.logout();}finally{c.dispose();await new Promise(resolve=>server.close(resolve));}
});
