import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
const hex=()=>randomBytes(32).toString('hex');
export async function verifyRecovery({query,run,database}) {
 const signatures=['recovery_limit(text,text,text)','request_password_reset(text,uuid,text)','finish_reset_delivery(text,uuid,boolean)','verify_reset_otp(text,uuid,text,boolean,text)','complete_password_reset(text,uuid,text,text)','issue_founder_session(uuid,uuid,text,text,boolean)','rotate_founder_session(text,text)'];
 for(const signature of signatures) assert.equal(await query(`select has_function_privilege('service_role','public.${signature}','EXECUTE') and not has_function_privilege('anon','public.${signature}','EXECUTE') and not has_function_privilege('authenticated','public.${signature}','EXECUTE');`),'t');
 const sid=randomUUID(),uid=randomUUID(),email=`${uid}@example.invalid`,id=randomUUID(),otp=hex(),token=hex(),refresh=hex(),next=hex();
 const oldHash='$2b$12$'+'A'.repeat(53),newHash='$2b$12$'+'B'.repeat(53);
 await run(`insert into startups(id) values('${sid}'); insert into users(id,startup_id,name,email,password_hash) values('${uid}','${sid}','Recovery fixture','${email}','${oldHash}');`);
 const request=(challenge=id)=>run(`select request_password_reset('${email}','${challenge}','${otp}');`);
 const finish=(accepted=true)=>run(`select finish_reset_delivery('${email}','${id}',${accepted});`);
 const verify=(match=true)=>run(`select verify_reset_otp('${email}','${id}','${otp}',${match},'${token}');`);
 const reset=()=>run(`select complete_password_reset('${email}','${id}','${token}','${newHash}');`);
 const issue=(hash=oldHash,key=refresh)=>run(`select id from issue_founder_session('${uid}','${sid}','${hash}','${key}',true);`);
 const rotate=()=>run(`select id from rotate_founder_session('${refresh}','${next}');`);
 assert.ok(await issue());
 assert.equal(await request(),'created');
 assert.equal(await request(randomUUID()),'ignored');
 assert.equal(await verify(),'invalid');
 assert.equal(await finish(),'t');
 assert.equal(await finish(),'f');
 assert.equal(await verify(false),'invalid');
 assert.equal(await run(`select attempts from auth_challenges where id='${id}';`),'1');
 assert.deepEqual((await Promise.all([verify(),verify()])).sort(),['invalid','verified']);
 assert.equal(await run(`select complete_password_reset('unknown@example.invalid','${id}','${token}','${newHash}');`),'f');
 assert.deepEqual((await Promise.all([reset(),reset()])).sort(),['f','t']);
 assert.equal(await issue(oldHash,hex()),'');
 assert.equal(await rotate(),'');
 assert.equal(await run(`select count(*) from founder_sessions where user_id='${uid}' and revoked_at is null;`),'0');
 assert.ok(await issue(newHash,hex()));
 const ip=hex(),account=hex();
 const limit=()=>run(`select recovery_limit('request','${ip}','${account}');`);
 const results=await Promise.all(Array.from({length:6},limit));
 assert.equal(results.filter(x=>x==='ok').length,5);
 assert.equal(results.filter(x=>x==='account_limited').length,1);
 // Expired windows restart at one; the new timestamp must be current.
 await run(`update recovery_limits set window_start=clock_timestamp()-interval '16 minutes' where key_digest in ('${ip}','${account}');`);
 assert.equal(await limit(),'ok');
 assert.equal(await run(`select count(*) from recovery_limits where key_digest in ('${ip}','${account}') and hits=1 and window_start>clock_timestamp()-interval '1 minute';`),'2');
 // Exercise both serial orders explicitly: session issued/rotated before reset,
 // then stale issue/rotation after reset (not a deterministic lock-wait test).
 const second=randomUUID(),secondOtp=hex(),secondToken=hex(),secondRefresh=hex(),rotated=hex();
 await run(`update auth_challenges set created_at=created_at-interval '1 minute',expires_at=expires_at-interval '1 minute',verified_at=verified_at-interval '1 minute',reset_expires_at=reset_expires_at-interval '1 minute' where id='${id}';`);
 assert.equal(await run(`select request_password_reset('${email}','${second}','${secondOtp}');`),'created');
 assert.equal(await run(`select finish_reset_delivery('${email}','${second}',true);`),'t');
 assert.equal(await run(`select verify_reset_otp('${email}','${second}','${secondOtp}',true,'${secondToken}');`),'verified');
 assert.ok(await issue(newHash,secondRefresh));
 assert.ok(await run(`select id from rotate_founder_session('${secondRefresh}','${rotated}');`));
 assert.equal(await run(`select complete_password_reset('${email}','${second}','${secondToken}','${oldHash}');`),'t');
 assert.equal(await issue(newHash,hex()),'');
 assert.equal(await run(`select id from rotate_founder_session('${rotated}','${hex()}');`),'');
 assert.equal(await run(`select count(*) from founder_sessions where user_id='${uid}' and revoked_at is null;`),'0');
 console.log('PASS',database,'REG-03 grants, cooldown, pending delivery, OTP attempts, concurrent verify/reset, session revocation, stale hash and limiter');
}
