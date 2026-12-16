import test from 'node:test';
import assert from 'node:assert/strict';
import {loadConfig} from '../src/config/env.js';
import {originGuard} from '../src/core/middleware/originGuard.js';
const nextOrigin='http://127.0.0.1:5172';
const localhostNext='http://localhost:5172';
const localhostOriginal='http://localhost:5173';
const original='http://127.0.0.1:5173';
function config(t){
  const previous=process.env;
  t.after(()=>{process.env=previous;});
  process.env={NODE_ENV:'development',JWT_SECRET:'a'.repeat(40),ADMIN_JWT_SECRET:'b'.repeat(40),SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture',CORS_ORIGINS:original,GOOGLE_REDIRECT_URI:original+'/oauth/gmail/callback'};
}
test('Next origin is explicit opt-in and original origin remains valid',t=>{
  config(t); assert.deepEqual(loadConfig().corsOrigins,[original]);
  process.env.CORS_ORIGINS+=','+[nextOrigin,localhostOriginal,localhostNext].join(',');
  assert.deepEqual(loadConfig().corsOrigins,[original,nextOrigin,localhostOriginal,localhostNext]);
  const guard=originGuard(loadConfig().corsOrigins);
  for(const origin of [original,nextOrigin,localhostOriginal,localhostNext,'http://127.0.0.1:9999',undefined]){
    let called=false; let error;
    guard({method:'POST',get:()=>origin},{},e=>{called=true;error=e;});
    assert.ok(called);
    if([original,nextOrigin,localhostOriginal,localhostNext].includes(origin)) assert.equal(error,undefined);
    else assert.equal(error.code,'CORS_ORIGIN_DENIED');
  }
});
test('Next origin exception does not broaden loopback or production policy',t=>{
  config(t);
  for(const origin of ['https://localhost:5172','http://[::1]:5172','https://127.0.0.1:5172','http://127.0.0.1:5172/path']){
    process.env.CORS_ORIGINS=origin; assert.throws(()=>loadConfig(),/CORS/);
  }
  process.env.CORS_ORIGINS=nextOrigin;
  process.env.GOOGLE_REDIRECT_URI=nextOrigin+'/oauth/gmail/callback';
  assert.throws(()=>loadConfig(),/redirect/);
  process.env.HOST='127.0.0.1';
  assert.equal(loadConfig().host,'127.0.0.1');
  assert.equal(process.env.NEXT_PUBLIC_BLUECODE_LIVE,undefined);
  process.env.NODE_ENV='production'; assert.throws(()=>loadConfig(),/CORS/);
});
