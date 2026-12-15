import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {checkPort,fixedFrontend} from '../scripts/dev-ports.mjs';
import {loadConfig} from '../src/config/env.js';

test('occupied port reports its owner without stopping the listener',async t=>{
  const owner=createServer().listen(0,'127.0.0.1');
  t.after(()=>owner.close());
  await once(owner,'listening');
  const port=owner.address().port;
  await assert.rejects(checkPort(port),error=>error.message.includes(String(port)) &&
    (process.platform!=='win32'||error.message.includes('PID '+process.pid)));
  assert.ok(owner.listening);
});
test('Vite rejects port overrides and fallback in serve and preview',async()=>{
  for(const isPreview of [false,true]){
    for(const options of [{port:0,strictPort:true},{port:5173,strictPort:false}]){
      await assert.rejects(fixedFrontend().configResolved({isPreview,server:options,preview:options}),/5173/);
    }
  }
  await assert.rejects(fixedFrontend().configResolved({env:{VITE_API_URL:'http://localhost:9999/api'}}),/4000/);
});
test('development enforces API, CORS and callback ports while test fixtures retain isolated ports',t=>{
  const before=process.env;
  t.after(()=>{process.env=before;});
  process.env={NODE_ENV:'development',JWT_SECRET:'a'.repeat(40),ADMIN_JWT_SECRET:'b'.repeat(40),
    SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture',CORS_ORIGINS:'http://127.0.0.1:5173',
    GOOGLE_REDIRECT_URI:'http://127.0.0.1:5173/oauth/gmail/callback'};
  assert.equal(loadConfig().port,4000);
  process.env.GOOGLE_REDIRECT_URI='http://localhost:4000/api/mail/auth/callback';
  const valid=process.env;
  for(const bad of [{PORT:'9999'},{CORS_ORIGINS:'http://localhost:9999'},{GOOGLE_REDIRECT_URI:'http://localhost:9999/oauth/gmail/callback'}]){
    process.env={...valid,...bad};
    assert.throws(()=>loadConfig(),/port|PORT|CORS/);
  }
  process.env={...valid,NODE_ENV:'test',PORT:'9999'};
  assert.equal(loadConfig().port,9999);
});
