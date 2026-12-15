import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

Object.assign(process.env,{JWT_SECRET:'offline-only-session-secret-123456789',
 SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
const {createApp}=await import('../src/app.js');
const {signToken}=await import('../src/core/middleware/auth.js');

test('Founder actions and write guards use the active session, role and workspace',async t=>{
 const user={id:randomUUID(),startup_id:randomUUID(),role:'owner'};
 const session={id:randomUUID(),user_id:user.id,startup_id:user.startup_id,expires_at:new Date(Date.now()+60000).toISOString()};
 const origin='http://127.0.0.1:5173';
 const server=createApp({corsOrigins:[origin]}).listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const api='http://127.0.0.1:'+server.address().port+'/api';
 const send=globalThis.fetch;
 const cookie='bc_access='+signToken(user,session);
 const request=(path,method='GET',csrf=false)=>send(api+path,{method,headers:{
  origin,cookie,...(csrf?{'X-CSRF-Token':'bluecode-browser'}:{})}});
 const calls=[];
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const url=new URL(input);
  assert.equal(url.host,'fixture.invalid');
  const name=url.pathname.split('/').at(-1);
  if(url.pathname.includes('/rpc/')){
   calls.push(name);
   const body=JSON.parse(init.body);
   if(name==='email_overview'){
    assert.deepEqual(body,{sid:user.startup_id,actor:user.id,kind:'dashboard'});
    return Response.json({counts:{followUpsDue:0},usage:{active:true},private:'not projected'});
   }
   assert.equal(name,'founder_pipeline_counts');
   assert.deepEqual(body,{p_startup:user.startup_id});
   return Response.json({stages:{Interested:1}});
  }
  assert.equal(init.method,'GET');
  assert.ok(['founder_sessions','users','startups'].includes(name));
  return Response.json({founder_sessions:session,users:user,startups:{status:'active'}}[name]);
 });
 const response=await request('/dashboard?view=actions&sid='+randomUUID());
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{active:true,counts:{followUpsDue:0},stages:{Interested:1}});
 assert.deepEqual(calls.sort(),['email_overview','founder_pipeline_counts']);
 assert.equal((await request('/reports?period=91')).status,400);
 assert.equal((await request('/pipeline?filter=invalid')).status,400);
 const writes=[['/settings','PATCH'],['/startup','PATCH'],['/icp/approve','POST'],
  ['/onboarding/dismiss-trial','POST'],['/subscriptions/claim-trial','POST']];
 for(const [path,method] of writes)assert.equal((await request(path,method)).status,403,path);
 user.role='member';
 for(const [path,method] of writes)assert.equal((await request(path,method,true)).status,403,path);
 for(const path of ['/dashboard','/pipeline','/reports'])assert.equal((await request(path)).status,403,path);
 session.revoked_at=new Date().toISOString();
 assert.equal((await request('/dashboard')).status,401);
 assert.equal(calls.length,2);
});
