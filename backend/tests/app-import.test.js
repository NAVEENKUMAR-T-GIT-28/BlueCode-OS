import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key';
const {createApp} = await import('../src/app.js');
test('core routes only; legacy routes disabled; exact origin guard', async()=>{
 const app=createApp({corsOrigins:['http://localhost:5173']},{rpc:async()=>({data:13}),from:()=>({select:async()=>({data:[]})})});
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 const url=`http://127.0.0.1:${server.address().port}`;
 try {
  assert.equal((await fetch(url+'/api/health')).status,200);
  assert.equal((await fetch(url+'/reference')).status,200);
  const spec=await (await fetch(url+'/openapi.json')).json();
  assert.ok(spec.paths['/api/onboarding/complete']);
  assert.equal((await fetch(url+'/api/ready')).status,503);
  assert.equal((await fetch(url+'/api/auth/me')).status,401);
  assert.equal((await fetch(url+'/api/mail/auth/status')).status,401);
  assert.equal((await fetch(url+'/api/mail/auth/callback')).status,401);
  assert.equal((await fetch(url+'/api/mail/auth/connect',{method:'POST',headers:{Origin:'http://localhost:5173'}})).status,403);
  assert.equal((await fetch(url+'/api/admin/users')).status,404);
  assert.equal((await fetch(url+'/api/health',{headers:{Origin:'http://localhost:9999'}})).status,403);
  assert.equal((await fetch(url+'/api/auth/login',{method:'POST'})).status,403);
  assert.equal((await fetch(url+'/api/health',{headers:{Origin:'http://localhost:5173'}})).headers.get('access-control-allow-origin'),'http://localhost:5173');
 } finally { await new Promise(resolve=>server.close(resolve)); }
});
