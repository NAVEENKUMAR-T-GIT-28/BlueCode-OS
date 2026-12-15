import test from 'node:test';
import assert from 'node:assert/strict';
import {createIntegrationClient} from '../src/shared/api/integration.js';
import {API_BASE} from '../src/config/ports.js';
const config={mode:'restricted-local',base:API_BASE,authorization:'read-only-local-test'};
test('restricted local requires explicit authorization and exact origin',()=>{
 for(const options of [{...config,authorization:undefined},{...config,base:'http://localhost:4000/api'},{...config,fixtureFetch(){}}]) assert.throws(()=>createIntegrationClient({...options,localFetch(){}}),/not authorized/);
 assert.throws(()=>createIntegrationClient(config),/not authorized/);
});
test('restricted local blocks business writes and allows session operations and reads',async()=>{
 const calls=[];const {api}=createIntegrationClient({...config,localFetch(url,options){calls.push([url.href,options.method]);assert.equal(options.credentials,'include');return Promise.resolve(new Response('{}'));}});
 for(const [path,method,body] of [['/settings','PATCH','{}'],['/auth/register','POST','{}'],['/subscriptions/claim-trial','POST','{}'],['/subscriptions/cancel','POST','{}'],['/icp','PUT','{}'],['/outreach/revisions','POST','{}'],['/prospects/discover','POST','{}']]) await assert.rejects(api(path,{method,body}));
 assert.equal(calls.length,0);
 await api('/auth/login',{method:'POST'});await api('/dashboard');await api('/auth/logout',{method:'POST'});
 assert.deepEqual(calls,[[API_BASE+'/auth/login','POST'],[API_BASE+'/dashboard','GET'],[API_BASE+'/auth/logout','POST']]);
});
