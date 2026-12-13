import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SUPABASE_URL='https://fixture.invalid';
process.env.SUPABASE_SERVICE_ROLE_KEY='fixture';
const {mountRecovery,recoveryMac,matchesDigest}=await import('../src/modules/auth/recovery.js');
const env={PASSWORD_RESET_OTP_SECRET:'fixture-secret-not-for-production-123456',SMTP_HOST:'localhost',SMTP_FROM_EMAIL:'platform@example.invalid'};
const address='owner@example.invalid';
function fixture({limit='ok',created='created',mailFails=false,config=env}={}) {
 const routes={},calls=[],mail=[];
 const database={rpc:async(name,args)=>{calls.push({name,args});return {data:name==='recovery_limit'?limit:name==='request_password_reset'?created:name==='finish_reset_delivery'?true:null};}};
 mountRecovery({post:(path,handler)=>routes[path]=handler},{database,env:config,floorMs:0,mailer:{sendPasswordResetOtp:async message=>{mail.push(message);if(mailFails)throw Error('fixture failure');}}});
 async function invoke(path,body,headers={}) {
  const result={status:200};
  const res={status(n){result.status=n;return this;},json(data){result.body=data;return this;}};
  await routes[path]({body,ip:'127.0.0.1',headers},res,e=>{result.status=e.status;result.code=e.code;});
  return result;
 }
 return {invoke,calls,mail};
}
test('OTP HMAC is bound to account and challenge; invalid digest rejected',()=>{
 const d=recoveryMac(env.PASSWORD_RESET_OTP_SECRET,'otp','id',address,'012345');
 assert.equal(matchesDigest(d,d),true);
 assert.equal(matchesDigest(d,recoveryMac(env.PASSWORD_RESET_OTP_SECRET,'otp','other',address,'012345')),false);
 assert.equal(matchesDigest(d,null),false);
});
test('request sends only a created challenge and records SMTP acceptance',async()=>{
 const f=fixture();const r=await f.invoke('/forgot-password',{email:address});
 assert.equal(r.status,202);assert.equal(f.mail.length,1);assert.match(f.mail[0].otp,/^[0-9]{6}$/);
 const args=f.calls.find(c=>c.name==='request_password_reset').args;
 assert.equal(args.p_otp_digest,recoveryMac(env.PASSWORD_RESET_OTP_SECRET,'otp',args.p_id,address,f.mail[0].otp));
 assert.equal(f.calls.find(c=>c.name==='finish_reset_delivery').args.p_accepted,true);
});
test('unknown account and failed SMTP receive identical generic response',async()=>{
 const unknown=fixture({created:'ignored'}),failed=fixture({mailFails:true});
 assert.deepEqual(await unknown.invoke('/forgot-password',{email:address}),await failed.invoke('/forgot-password',{email:address}));
 assert.equal(unknown.mail.length,0);assert.equal(failed.calls.find(c=>c.name==='finish_reset_delivery').args.p_accepted,false);
});
test('IP denial, account denial and missing config fail closed',async()=>{
 for(const [options,status] of [[{limit:'ip_limited'},429],[{limit:'account_limited'},202],[{config:{}},503]]){
  const f=fixture(options);assert.equal((await f.invoke('/forgot-password',{email:address})).status,status);assert.equal(f.mail.length,0);assert.ok(!f.calls.some(c=>c.name==='request_password_reset'));
 }
});
test('reset rejects duplicate recovery cookies and mismatched passwords',async()=>{
 const f=fixture(),body={email:address,newPassword:'new-password',confirmPassword:'new-password'};
 assert.equal((await f.invoke('/reset-password',body,{cookie:'bc_recovery=a; bc_recovery=b'})).status,400);
 assert.equal((await f.invoke('/reset-password',{...body,confirmPassword:'different'})).status,400);
 assert.ok(!f.calls.some(c=>c.name==='complete_password_reset'));
});
