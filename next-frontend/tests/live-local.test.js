import test from 'node:test';
import assert from 'node:assert/strict';
import {browserMode,liveBrowserOptions} from '../src/config/restricted-browser.js';
import {createIntegrationClient} from '../src/shared/api/integration.js';
test('live development mode is explicit and exclusive',()=>{
 assert.equal(browserMode({live:'1',development:true}),'live');
 for(const options of [{live:'1'},{live:'1',fixture:'1',development:true},{live:'1',restricted:'1',development:true}])assert.throws(()=>browserMode(options));
 assert.throws(()=>liveBrowserOptions('http://localhost:5172',()=>{}));
});
test('live client shares transport and allows backend business routes',async()=>{
 const calls=[];const options=liveBrowserOptions('http://127.0.0.1:5172',async(url,init)=>{calls.push([url.href,init.method,init.credentials]);return new Response('{}');});
 const client=createIntegrationClient(options);
 assert.equal(client,createIntegrationClient(options));
 await client.api('/prospects/discover',{method:'POST',body:'{}'});
 assert.deepEqual(calls,[['http://127.0.0.1:4000/api/prospects/discover','POST','include']]);
 await assert.rejects(client.api('/../../outside'),/Invalid API path/);
});
