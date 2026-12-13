import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../../infrastructure/database/supabase.js';
import { createTransactionalMailer, readSmtpConfig } from '../../infrastructure/providers/smtp/client.js';
import { cookie, digest, secret, clearCookies } from '../../core/middleware/auth.js';
import { wrap, parse, HttpError } from '../../shared/helpers.js';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).refine(v => Buffer.byteLength(v) <= 72);
const requestSchema = z.object({email}).strict();
const verifySchema = z.object({email, otp:z.string().regex(/^\d{6}$/)}).strict();
const resetSchema = z.object({email,newPassword:password,confirmPassword:password}).strict()
  .refine(v => v.newPassword === v.confirmPassword, {path:['confirmPassword'],message:'Passwords must match'});
const invalid = () => new HttpError(400,'Invalid or expired recovery authorization',undefined,'RECOVERY_INVALID');
const unavailable = () => new HttpError(503,'Recovery temporarily unavailable',undefined,'RECOVERY_UNAVAILABLE');
const cookieOptions = {httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/api/auth/reset-password'};
const hex = /^[0-9a-f]{64}$/;
const tokenPattern = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{64})$/;
export const recoveryMac = (key, ...parts) => createHmac('sha256',key).update(JSON.stringify(['bluecode-recovery-v1',...parts])).digest('hex');
export function matchesDigest(a,b) {
  const valid = typeof a==='string' && hex.test(a) && typeof b==='string' && hex.test(b);
  const left = Buffer.from(valid?a:'0'.repeat(64),'hex');
  const right = Buffer.from(valid?b:'1'.repeat(64),'hex');
  return timingSafeEqual(left,right) && valid;
}
export function mountRecovery(router,{database=db,env=process.env,mailer=createTransactionalMailer({env}),floorMs=350,maxPending=16}={}) {
  let pending=0;
  const waitFloor=started=>delay(Math.max(0,floorMs-(performance.now()-started)));
  function config() {
    const key=env.PASSWORD_RESET_OTP_SECRET;
    try {
      if (!key || Buffer.byteLength(key)<32 || key===env.JWT_SECRET || key===env.SMTP_PASS || !readSmtpConfig(env)) throw unavailable();
    } catch { throw unavailable(); }
    return key;
  }
  async function safe(operation) {
    try { const {data,error}=await operation; if(error) throw unavailable(); return data; }
    catch { throw unavailable(); }
  }
  const rpc=(name,args)=>safe(database.rpc(name,args));
  async function limit(req,key,action,address) {
    if (!req.ip) throw unavailable();
    const result=await rpc('recovery_limit',{p_action:action,p_ip_key:recoveryMac(key,'ip',req.ip),p_account_key:recoveryMac(key,'account',address)});
    if(result==='ip_limited') throw new HttpError(429,'Too many requests',undefined,'RATE_LIMITED');
    if(result==='account_limited') return false;
    if(result!=='ok') throw unavailable();
    return true;
  }
  const acceptedResponse=res=>res.status(202).json({success:true,message:'If the account is eligible, a recovery code will be sent.'});
  router.post('/forgot-password',wrap(async(req,res)=>{
    const started=performance.now();
    const {email:address}=parse(requestSchema,req.body);
    const key=config();
    if(await limit(req,key,'request',address) && pending<maxPending) {
      pending++;
      const id=randomUUID(),otp=String(randomInt(1000000)).padStart(6,'0');
      let created;
      try { created=await rpc('request_password_reset',{p_email:address,p_id:id,p_otp_digest:recoveryMac(key,'otp',id,address,otp)}); }
      catch(e) { pending--; throw e; }
      if(created==='created') {
        // No durable plaintext queue. A process crash leaves a pending, unusable challenge.
        void (async()=>{
          let accepted=false;
          try { await mailer.sendPasswordResetOtp({email:address,otp}); accepted=true; } catch { /* generic response */ }
          try { await rpc('finish_reset_delivery',{p_email:address,p_id:id,p_accepted:accepted}); } catch { /* fail closed; never retry delivery */ }
          finally { pending--; }
        })();
      } else { pending--; if(created!=='ignored') throw unavailable(); }
    }
    await waitFloor(started);
    acceptedResponse(res);
  }));
  router.post('/verify-otp',wrap(async(req,res)=>{
    const started=performance.now();
    try {
    const {email:address,otp}=parse(verifySchema,req.body),key=config();
    if(!await limit(req,key,'verify',address)) throw invalid();
    const user=await safe(database.from('users').select('id,startup_id').ilike('email',address.replace(/[\\%_]/g, '\\$&')).eq('role','owner').maybeSingle());
    const challenge=user?await safe(database.from('auth_challenges').select('id,otp_digest').eq('startup_id',user.startup_id).eq('user_id',user.id).eq('purpose','password_reset').is('consumed_at',null).is('invalidated_at',null).maybeSingle()):null;
    const observed=challenge?.otp_digest || '0'.repeat(64);
    const match=matchesDigest(recoveryMac(key,'otp',challenge?.id || 'missing',address,otp),observed);
    const token=secret();
    if(!challenge) throw invalid();
    const result=await rpc('verify_reset_otp',{p_email:address,p_id:challenge.id,p_expected_digest:observed,p_match:match,p_reset_digest:digest(token)});
    if(result!=='verified') throw invalid();
    await waitFloor(started);
    res.cookie('bc_recovery',`${challenge.id}.${token}`,{...cookieOptions,maxAge:300000});
    res.json({success:true});
    } catch(error) { await waitFloor(started); throw error; }
  }));
  router.post('/reset-password',wrap(async(req,res)=>{
    const {email:address,newPassword}=parse(resetSchema,req.body),key=config();
    if(!await limit(req,key,'reset',address)) throw invalid();
    const token=tokenPattern.exec(cookie(req,'bc_recovery'));
    if(!token) throw invalid();
    const hash=await bcrypt.hash(newPassword,12);
    const result=await rpc('complete_password_reset',{p_email:address,p_id:token[1],p_reset_digest:digest(token[2]),p_password_hash:hash});
    if(result!==true) throw invalid();
    res.clearCookie('bc_recovery',cookieOptions);
    clearCookies(res);
    res.json({success:true});
  }));
}
