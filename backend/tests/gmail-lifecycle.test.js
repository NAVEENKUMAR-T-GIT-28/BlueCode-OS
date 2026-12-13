import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';

Object.assign(process.env,{SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture',JWT_SECRET:'gmail-lifecycle-fixture-secret',
 EMAIL_PROVIDER:'GMAIL_API',GOOGLE_CLIENT_ID:'fixture-client',GMAIL_VERIFIED_ZERO_COST_CLIENT_ID:'fixture-client',GOOGLE_CLIENT_SECRET:'fixture-secret',TOKEN_ENCRYPTION_KEY:'cd'.repeat(32),
 GOOGLE_REDIRECT_URI:'http://localhost:4000/api/mail/auth/callback',CORS_ORIGINS:'http://localhost:5173'});
const {createApp}=await import('../src/app.js');
const {signToken}=await import('../src/core/middleware/auth.js');
const {unseal}=await import('../src/infrastructure/providers/gmail/client.js');

test('legacy send cannot submit even if imported directly',async t=>{
 const {send}=await import('../src/modules/outreach/services/delivery.js');
 t.mock.method(globalThis,'fetch',async input=>{
  assert.equal(new URL(input).hostname,'fixture.invalid');
  return Response.json([]);
 });
 await assert.rejects(send(randomUUID(),{to:'fixture@example.invalid'},randomUUID()),/Legacy submission disabled/);
});

test('disconnect after message reservation prevents Gmail dispatch',async t=>{
 const {revision,deliverQueued}=await import('../src/modules/outreach/services/submission.js');
 const {seal}=await import('../src/infrastructure/providers/gmail/client.js');
 const sid=randomUUID(),cipher=seal('fixture',sid);
 let reserved=false,failed=false,dispatches=0;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const url=new URL(input),table=url.pathname.split('/').pop();
  if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'synthetic'});
  if(url.hostname==='gmail.googleapis.com'){dispatches++;throw Error('unexpected dispatch');}
  assert.equal(url.hostname,'fixture.invalid');
  if(table==='gmail_mailbox_transition')return Response.json(true);
  if(table==='outreach_revision'){
   reserved=JSON.parse(init.body).action==='enqueue';
   return Response.json({revisionId:id});
  }
  if(table==='outreach_draft_revisions')return Response.json({id,approved_by:user.id,recipient:'fixture@example.invalid',subject:'Fixture',body:'Body'});
  if(table==='mailbox_connections')return Response.json([{email:'owner@example.invalid',gmail_refresh_cipher:cipher}]);
  if(table==='outreach_dispatch'){
   const claim=JSON.parse(init.body);
   // Disconnect invalidates the encrypted credential before the atomic claim.
   failed=reserved&&claim.action==='claim'&&claim.payload.cipher===cipher&&claim.rid===id;
   return Response.json('blocked');
  }
  throw Error('Unexpected fixture request');
 });
 const user={startupId:sid,id:randomUUID()},id=randomUUID();
 await revision(user,'enqueue',{revisionId:id,confirm:true});
 await assert.rejects(deliverQueued(user,id),/Dispatch blocked/);
 assert.ok(reserved&&failed);
 assert.equal(dispatches,0);
});

test('Gmail OAuth state is session-bound, one-use and mailbox-safe across connect, reconnect and disconnect',async t=>{
 const user={id:randomUUID(),startup_id:randomUUID(),role:'owner'},session={id:randomUUID(),user_id:null,startup_id:null,
   expires_at:new Date(Date.now()+3600000).toISOString(),revoked_at:null};
 session.user_id=user.id;session.startup_id=user.startup_id;
 let pauseExchange=null;
 let stateRow=null,mailbox=null,omitRefresh=false,profileEmail='founder@example.invalid',tokenCalls=0,revocations=0,challenge='';
 const startInstance=async()=>{
  const instance=await new Promise(resolve=>{const app=createApp({nodeEnv:'test',corsOrigins:['http://localhost:5173']}).listen(0,'127.0.0.1',()=>resolve(app));});
  t.after(()=>new Promise(resolve=>instance.close(resolve)));
  return instance;
 };
 let server=await startInstance();
 const realFetch=globalThis.fetch;
 t.mock.method(globalThis,'fetch',async(input,init={})=>{
  const url=new URL(input);
  if(url.hostname==='oauth2.googleapis.com'){
   if(url.pathname.endsWith('/revoke')){
    assert.equal(mailbox.gmail_refresh_cipher,null);
    revocations++;
    if(revocations>1)throw new Error('lost acknowledgement');
    assert.equal(init.body.get('token'),'replacement');
    return new Response(null,{status:200});
   }
   const fields=new URLSearchParams(init.body);
   if(fields.get('grant_type')==='authorization_code'){
    if(pauseExchange) await pauseExchange();
    tokenCalls++;assert.equal(createHash('sha256').update(fields.get('code_verifier')).digest('base64url'),challenge);
    return Response.json({access_token:'fixture-access',...(omitRefresh?{}:{refresh_token:'fixture-refresh'}),scope:'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly'});
   }
   return Response.json({access_token:'fixture-refreshed-access',...(fields.get('refresh_token')==='fixture-refresh'&&rotate?{refresh_token:'replacement'}:{})});
  }
  if(url.hostname==='gmail.googleapis.com')return Response.json({emailAddress:profileEmail});
  assert.equal(url.hostname,'fixture.invalid');
  const table=url.pathname.split('/').pop(),body=init.body?JSON.parse(init.body):null,params=url.searchParams;
  const response=(rows,status=200)=>{
   const data=Array.isArray(rows)?rows:rows?[rows]:[];
   const object=new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object');
   return Response.json(object?(data[0]??null):data,{status});
  };
  if(table==='founder_sessions')return response(params.get('id')==='eq.'+session.id?session:null);
  if(table==='users')return response(params.get('id')==='eq.'+user.id&&params.get('startup_id')==='eq.'+user.startup_id?user:null);
  if(table==='startups')return response({status:'active'});
  if(table==='gmail_mailbox_transition'){
   const {sid,action,payload:p}=body; assert.equal(sid,user.startup_id);
   let result=false;
   if(action==='begin'&&!stateRow&&!mailbox?.revocation_id){stateRow={...p,consumed:false};result=true;}
   if(mailbox?.revocation_id){
    if(action!=='ack_revoke'||p.operation!==mailbox.revocation_id)return Response.json(false);
    mailbox.revocation_acknowledged=true;
    return Response.json(true);
   }
   if(action==='disconnect'){stateRow=null;if(mailbox)mailbox={...mailbox,connected:false,reauth_required:false,revocation_id:p.expected_cipher?p.operation:null,gmail_refresh_cipher:null};result=true;}
   if(stateRow && stateRow.state_hash===p.state_hash){
    if(action==='consume'&&!stateRow.consumed&&stateRow.session_id===p.session_id){stateRow.consumed=true;result=true;}
    if(action==='cancel'){stateRow=null;result=true;}
    if(action==='finish'&&stateRow.consumed&&!session.revoked_at&&(!mailbox?.email||mailbox.email===p.email)&&(mailbox?.gmail_refresh_cipher??null)===p.expected_cipher){mailbox={email:p.email,connected:true,reauth_required:false,gmail_refresh_cipher:p.cipher};stateRow=null;result=true;}
   }
   return Response.json(result);
  }
  if(table==='mailbox_connections'){
   if(init.method==='POST'){mailbox=body;return response([mailbox]);}
   if(init.method==='PATCH'){mailbox={...mailbox,...body};return response([mailbox]);}
   return response(mailbox);
  }
  return response([]);
 });
 const request=(path,{method='GET',body,auth=true,cookie='',csrf=method!=='GET',origin=method==='POST'}={})=>realFetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
  method,redirect:'manual',headers:{'Content-Type':'application/json',...(auth?{Cookie:['bc_access='+signToken(user,session),cookie].filter(Boolean).join('; ')}:{}),...(cookie&&!auth?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':'bluecode-browser'}:{}),...(origin?{Origin:'http://localhost:5173'}:{})},body:body&&JSON.stringify(body)});
 const start=async()=>{
  const res=await request('mail/auth/connect',{method:'POST',body:{}});assert.equal(res.status,200,await res.clone().text());
  return {data:await res.json(),cookie:res.headers.get('set-cookie').split(';')[0]};
 };
 const callback=(data, cookie, extras={})=>request('mail/auth/callback?'+new URLSearchParams({state:data.state,...extras}),{cookie,csrf:true});

 let rotate=false,flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');
 const wrongSession={...session,id:randomUUID()};
 assert.equal((await realFetch('http://127.0.0.1:'+server.address().port+'/api/mail/auth/callback?'+new URLSearchParams({state:flow.data.state,code:'wrong-session'}),{
  redirect:'manual',headers:{Cookie:'bc_access='+signToken(user,wrongSession)+'; '+flow.cookie}})).status,401);
 assert.equal(tokenCalls,0,'wrong session must not exchange');
 assert.equal((await callback(flow.data,flow.cookie,{error:'access_denied'})).status,400);
 assert.equal(tokenCalls,0,'consent denial must not exchange');

 flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');omitRefresh=true;
 assert.equal((await callback(flow.data,flow.cookie,{code:'first-time-no-refresh'})).status,400);
 assert.equal(mailbox,null);

 omitRefresh=false;flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');
 assert.equal((await callback(flow.data,flow.cookie,{code:'first-time'})).status,200);
 assert.equal(mailbox.email,profileEmail);assert.ok(mailbox.gmail_refresh_cipher);
 const storedCipher=mailbox.gmail_refresh_cipher;
 const exchangesBeforeReplay=tokenCalls;
 assert.equal((await callback(flow.data,flow.cookie,{code:'replay'})).status,400);
 assert.equal(tokenCalls,exchangesBeforeReplay);

 omitRefresh=true;flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');
 assert.equal((await callback(flow.data,flow.cookie,{code:'same-mailbox'})).status,200);
 assert.equal(unseal(mailbox.gmail_refresh_cipher,user.startup_id),'fixture-refresh');
 assert.notEqual(mailbox.gmail_refresh_cipher,storedCipher); // Fresh AES-GCM nonce, same verified token.
 rotate=true;
 server=await startInstance();
 flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');
 assert.equal((await callback(flow.data,flow.cookie,{code:'rotation'})).status,200);
 assert.equal(unseal(mailbox.gmail_refresh_cipher,user.startup_id),'replacement');
 flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');
 pauseExchange=async()=>{session.revoked_at=new Date().toISOString();};
 assert.equal((await callback(flow.data,flow.cookie,{code:'revoked'})).status,401);
 assert.equal(unseal(mailbox.gmail_refresh_cipher,user.startup_id),'replacement');
 session.revoked_at=null;pauseExchange=null;

 flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');profileEmail='other@example.invalid';
 assert.equal((await callback(flow.data,flow.cookie,{code:'different-mailbox'})).status,409);
 assert.equal(mailbox.email,'founder@example.invalid');
 profileEmail='founder@example.invalid';

 const status=await request('mail/auth/status');assert.equal((await status.json()).status,'connected');
 assert.equal((await request('mail/auth/disconnect',{method:'POST',body:{}})).status,204);
 assert.equal(revocations,1);assert.equal(mailbox.email,'founder@example.invalid');assert.equal(mailbox.gmail_refresh_cipher,null);
 assert.equal((await request('mail/auth/status')).status,200);
 assert.equal(mailbox.revocation_acknowledged,true);
 assert.equal((await request('mail/auth/connect',{method:'POST'})).status,409);
 // Simulate an operator confirming provider removal before testing callback cancellation.
 mailbox.revocation_id=null;
 server=await startInstance();
 omitRefresh=false;flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');
 let entered,release;const enteredPromise=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 pauseExchange=async()=>{entered();await gate;};
 const pending=callback(flow.data,flow.cookie,{code:'delayed'});
 await enteredPromise;
 try {
  assert.equal((await request('mail/auth/connect',{method:'POST',body:{}})).status,409);
  assert.equal((await request('mail/auth/disconnect',{method:'POST',body:{}})).status,204);
 } finally {release();}
 assert.equal((await pending).status,409);
 assert.equal(mailbox.connected,false);assert.equal(mailbox.gmail_refresh_cipher,null);
 pauseExchange=null;flow=await start();challenge=new URL(flow.data.url).searchParams.get('code_challenge');
 assert.equal((await callback(flow.data,flow.cookie,{code:'after-cancel'})).status,200);
 assert.equal(revocations,1,'cancelling an unconnected attempt never revokes');
 assert.equal((await request('mail/auth/disconnect',{method:'POST'})).status,202);
 assert.equal((await (await request('mail/auth/status')).json()).status,'revocation_uncertain');
 assert.equal((await request('mail/auth/connect',{method:'POST'})).status,409);
 assert.equal((await request('mail/auth/disconnect',{method:'POST'})).status,409);
 assert.equal(revocations,2);
});
