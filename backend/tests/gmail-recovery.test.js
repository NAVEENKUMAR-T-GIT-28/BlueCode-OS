import test from 'node:test';
import assert from 'node:assert/strict';
import { authorization, verifyState, codeVerifier, stateDigest, seal, unseal, checkGrant, refreshAccessToken } from '../src/infrastructure/providers/gmail/client.js';
process.env.JWT_SECRET = 'test-only-gmail-state-secret';
process.env.GOOGLE_CLIENT_ID = 'test-client';
process.env.GOOGLE_REDIRECT_URI = 'http://localhost:4000/api/mail/auth/callback';
process.env.TOKEN_ENCRYPTION_KEY = 'ab'.repeat(32);
const user = {id:'user-a',startupId:'workspace-a',sessionId:'session-a'};
test('OAuth state binds user, tenant and session; PKCE is stable',()=>{
 const {state,url}=authorization(user,'http://localhost:5173');
 assert.equal(verifyState(state,user).session,user.sessionId);
 assert.equal(new URL(url).searchParams.get('code_challenge_method'),'S256');
 assert.equal(codeVerifier(state),codeVerifier(state));
 for(const changed of [{id:'other'},{startupId:'other'},{sessionId:'other'}]) assert.throws(()=>verifyState(state,{...user,...changed}));
 assert.throws(()=>verifyState(state));
 assert.throws(()=>verifyState(state+'x',user));
});
test('refresh token encryption is tenant bound; incomplete grants fail',()=>{
 const cipher=seal('test-refresh',user.startupId);
 assert.equal(unseal(cipher,user.startupId),'test-refresh');
 assert.throws(()=>unseal(cipher,'other'));
 assert.throws(()=>checkGrant({refresh_token:'test',scope:'https://www.googleapis.com/auth/gmail.send'}));
});
test('state is stored as a one-way digest and grants need both scopes',()=>{
 const {state}=authorization(user,'http://localhost:5173');
 assert.notEqual(stateDigest(state),state);
 assert.equal(stateDigest(state).length,64);
 assert.doesNotThrow(()=>checkGrant({scope:'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly'}));
 assert.throws(()=>checkGrant({scope:'https://www.googleapis.com/auth/gmail.send'}));
});
test('concurrent refresh calls share one provider exchange',async t=>{
 let count=0;
 t.mock.method(globalThis,'fetch',async()=>{count++;await new Promise(resolve=>setTimeout(resolve,20));return Response.json({access_token:'fixture-access',refresh_token:'rotated-refresh'});});
 const grants=await Promise.all([refreshAccessToken('fixture-refresh'),refreshAccessToken('fixture-refresh')]);
 assert.equal(count,1);assert.deepEqual(grants[0],grants[1]);assert.equal(grants[0].refresh_token,'rotated-refresh');
});

test('Gmail pricing is bound to the verified client',async()=>{
 const {gmailDirectCost}=await import('../src/infrastructure/providers/gmail/client.js');
 const config={EMAIL_PROVIDER:'GMAIL_API',GOOGLE_CLIENT_ID:'fixture'};
 assert.throws(()=>gmailDirectCost(config));
 assert.throws(()=>gmailDirectCost({...config,GMAIL_VERIFIED_ZERO_COST_CLIENT_ID:'other'}));
 assert.equal(gmailDirectCost({...config,GMAIL_VERIFIED_ZERO_COST_CLIENT_ID:'fixture'}),0);
});
test('only invalid_grant marks the grant as requiring reauthorization',async t=>{
 let code='invalid_client';
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:code},{status:400}));
 await assert.rejects(refreshAccessToken('fixture-classification'),e=>e.code!=='GMAIL_REAUTH_REQUIRED');
 code='invalid_grant';
 await assert.rejects(refreshAccessToken('fixture-classification'),e=>e.code==='GMAIL_REAUTH_REQUIRED');
});
