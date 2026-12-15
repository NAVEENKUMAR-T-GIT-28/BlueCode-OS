import test from 'node:test';
import assert from 'node:assert/strict';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
import {createIntegrationClient} from '../src/shared/api/integration.js';
test('explicit read and authentication endpoints accepted',()=>{
 for(const p of ['/dashboard?view=founder','/auth/me','/prospects/12345678-1234-1234-1234-123456789abc/intelligence?icpId=x','/subscriptions/usage']) assert.doesNotThrow(()=>assertEndpoint(p));
 for(const p of ['/auth/login','/auth/logout']) assert.doesNotThrow(()=>assertEndpoint(p,'POST'));
});
test('unknown routes and provider operations never dispatch',async()=>{
 const {api}=createIntegrationClient({mode:'fixture',fixtureFetch(){assert.fail('dispatch');}});
 for(const [p,m] of [['/admin/users','GET'],['/mail/auth/callback','GET'],['/prospects/discover','POST'],['/outreach/revisions','POST'],['/settings','PATCH'],['/auth/refresh','POST'],['/dashboard/extra','GET'],['/auth/login?x=1','POST']]) await assert.rejects(api(p,{method:m}),/not authorized/);
});
test('ambiguous paths rejected before dispatch',()=>{
 for(const p of ['/a/../dashboard','/dashboard%2f','//dashboard','/dashboard#x','/dashboard\\x']) assert.throws(()=>assertEndpoint(p),/Invalid API path/);
});
