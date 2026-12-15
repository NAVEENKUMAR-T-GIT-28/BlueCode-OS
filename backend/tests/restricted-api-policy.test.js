import test from 'node:test';
import assert from 'node:assert/strict';
import {allowed,gate,databaseFetch} from '../scripts/restricted-api-policy.mjs';
test('only exact reads and session mutations allowed',()=>{
 for(const p of ['/api/dashboard?view=actions','/api/auth/me?view=founder','/api/mail/auth/status'])assert.equal(allowed('GET',p),true);
 for(const p of ['/api/auth/login','/api/auth/logout','/api/auth/refresh'])assert.equal(allowed('POST',p),true);
 for(const p of ['/api/mail/auth/callback','/api/mail/track/x','/api/outreach/track/x','/api/auth/register','/api/auth/login?x=1','/api/prospects/%2e%2e','/api/prospects/../dashboard','/api/outreach/send'])for(const m of ['GET','POST','PATCH','DELETE'])assert.equal(allowed(m,p),false);
 assert.equal(allowed('PATCH','/api/settings'),false);
});
test('gate blocks wrong origin and preflight for forbidden writes',()=>{
 const run=(method,originalUrl,headers)=>{let result;gate({method,originalUrl,headers},{status(n){result=n;return this},json(){}},()=>result=200);return result;};
 assert.equal(run('OPTIONS','/api/settings',{origin:'http://127.0.0.1:5172','access-control-request-method':'PATCH'}),403);
 assert.equal(run('POST','/api/auth/login',{}),403);
 assert.equal(run('GET','/api/dashboard',{origin:'http://localhost:5172'}),403);
 assert.equal(run('GET','/api/dashboard',{}),200);
});
test('database transport pins destination and rejects redirects',()=>{
 const fetch=databaseFetch((url,init)=>[url.href,init.redirect]);
 assert.deepEqual(fetch('http://127.0.0.1:54042/rest/v1/plans?select=code'),['http://127.0.0.1:54042/plans?select=code','error']);
 for(const u of ['https://example.invalid/rest/v1/plans','http://127.0.0.1:11400/api/generate','http://127.0.0.1:54042/auth/v1/users','http://user@127.0.0.1:54042/rest/v1/plans'])assert.throws(()=>fetch(u));
});
