import test from 'node:test';
import assert from 'node:assert/strict';
import {readSmtpConfig, createTransactionalMailer} from '../src/infrastructure/providers/smtp/client.js';
const env = {SMTP_HOST:'localhost', SMTP_PORT:'1025', SMTP_FROM_EMAIL:'recovery@example.com'};
test('unconfigured SMTP remains optional and fails closed on send', async () => {
  assert.equal(readSmtpConfig({}), null);
  await assert.rejects(createTransactionalMailer({env:{}}).sendPasswordResetOtp({email:'a@example.com',otp:'123456'}), /unavailable/);
});
test('production requires authenticated TLS and validates configuration', () => {
  assert.throws(()=>readSmtpConfig({...env,NODE_ENV:'production'}));
  const c = readSmtpConfig({...env,NODE_ENV:'production',SMTP_USER:'u',SMTP_PASS:'p'});
  assert.equal(c.transport.requireTLS,true); assert.equal(c.transport.tls.rejectUnauthorized,true);
  assert.throws(()=>readSmtpConfig({...env,SMTP_PORT:'0'}));
});
test('mock delivery uses platform sender and preserves leading zero', async () => {
  let message;
  const mailer = createTransactionalMailer({env,createTransport:()=>({sendMail:async m=>{message=m;return {accepted:[m.to]};}})});
  await mailer.sendPasswordResetOtp({email:'a@example.com',otp:'012345'});
  assert.equal(message.from.address,env.SMTP_FROM_EMAIL); assert.match(message.text,/012345/);
  await assert.rejects(mailer.sendPasswordResetOtp({email:'a@example.com,b@example.com',otp:'012345'}),/Invalid/);
});
test('SMTP errors are sanitized and rejected recipients fail closed', async () => {
  for (const sendMail of [async()=>{throw new Error('secret');},async()=>({accepted:[]})]) {
    await assert.rejects(createTransactionalMailer({env,createTransport:()=>({sendMail})}).sendPasswordResetOtp({email:'a@example.com',otp:'123456'}), {message:'Platform SMTP delivery failed'});
  }
});
