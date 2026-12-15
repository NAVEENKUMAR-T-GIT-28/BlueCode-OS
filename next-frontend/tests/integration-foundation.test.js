import test from 'node:test';
import assert from 'node:assert/strict';
import {createIntegrationClient} from '../src/shared/api/integration.js';
test('passive default and unauthorized modes fail closed',async()=>{
 await assert.rejects(createIntegrationClient().api('/auth/me'),/disabled/);
 for(const mode of ['live','restricted','mock','fixture']) assert.throws(()=>createIntegrationClient({mode}),/not authorized/);
 assert.throws(()=>createIntegrationClient({mode:'fixture',base:'https://example.org/api',fixtureFetch(){}}),/Unexpected/);
});
test('fixture transport preserves request ID and disables caching',async()=>{
 const {api}=createIntegrationClient({mode:'fixture',fixtureFetch(url,o){
 assert.equal(url.href,'http://127.0.0.1:4000/api/auth/me'); assert.equal(o.cache,'no-store');
 return new Response(JSON.stringify({success:false,error:'Denied',code:'FORBIDDEN',requestId:'fixture-1'}),{status:403});
 }});
 await assert.rejects(api('/auth/me'),{status:403,code:'FORBIDDEN',requestId:'fixture-1'});
});
test('encoded path separators and traversal rejected before fixture dispatch',async()=>{
 const {api}=createIntegrationClient({mode:'fixture',fixtureFetch(){assert.fail('dispatch');}});
 for(const path of ['/a%2fb','/a%5cb','/%2e%2e/private','/%252f','/a%00']) await assert.rejects(api(path),/Invalid API path/);
});
