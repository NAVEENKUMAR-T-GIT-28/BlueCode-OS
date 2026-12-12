import {legalConsentsSchema} from '../currentAgreements.js';
import { Router } from "express";
import { navigation } from "../../founder/profile.js";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db, audit } from "../../../infrastructure/database/supabase.js";
import { requireAuth, digest, secret, cookie, setCookies, clearCookies, activeUser, denied } from "../../../core/middleware/auth.js";
import { wrap, parse, ok, HttpError } from "../../../shared/helpers.js";

const r = Router();
r.use((req,res,next)=>{res.set('Cache-Control','no-store');if(req.method==='POST'&&req.get('X-CSRF-Token')!=='bluecode-browser')return next(new HttpError(403,'CSRF header required'));next();});
async function startSession(res,user){
 const refresh=secret();
 const session=ok(await db.from('founder_sessions').insert({user_id:user.id,startup_id:user.startup_id,refresh_digest:digest(refresh),expires_at:new Date(Date.now()+7*86400000).toISOString()}).select('id,expires_at').single());
 setCookies(res,user,session,refresh);
}

const pub = (u) => ({ id: u.id, startupId: u.startup_id, name: u.name, email: u.email, role: u.role });

const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).refine(v=>Buffer.byteLength(v)<=72,"Password exceeds 72 UTF-8 bytes"),
  legalConsents: legalConsentsSchema
});
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).refine(v=>Buffer.byteLength(v)<=72)
});

r.post("/register", wrap(async (req, res) => {
  const { name, email, password, legalConsents } = parse(registerSchema, req.body);

  const password_hash = await bcrypt.hash(password, 12);

  // Registration creates identity and legal records, not a trial.
  const created = ok(await db.rpc("register_startup_user", {
    p_name: name, p_email: email, p_password_hash: password_hash, p_trial_ends_at: null,
    p_legal_consents: legalConsents, p_ip: req.ip, p_user_agent: req.get('user-agent') || null
  }), "Could not create account");
  const user = Array.isArray(created) ? created[0] : created;
  if (!user) throw new HttpError(500, "Account registration returned no user", undefined, "REGISTRATION_FAILED");
  audit(user.id, "auth.register", { startup_id: user.startup_id });
  await startSession(res,user);
  res.status(201).json({ user: pub(user) });
}));

r.post("/login", wrap(async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const user = ok(await db.from("users").select("*").eq("email", email).maybeSingle());
  const good = user && (await bcrypt.compare(password, user.password_hash));
  if (!good) throw new HttpError(401, "Invalid email or password");
  ok(await db.from("users").update({ last_login_at: new Date().toISOString() }).eq("id", user.id));
  audit(user.id, "auth.login");
  await activeWorkspace(user);
  await startSession(res,user);
  res.json({ user: pub(user) });
}));

r.get("/me", requireAuth, wrap(async (req, res) => {
  const user = ok(await db.from("users").select("id,startup_id,name,email,role").eq("startup_id",req.user.startupId).eq("id", req.user.id).maybeSingle());
  if (!user) throw new HttpError(401, "User no longer exists");
  res.json({ user: pub(user), ...(req.query.view === "founder" && {navigation:await navigation(req.user)}) });
}));

async function activeWorkspace(user){const s=ok(await db.from('startups').select('status').eq('id',user.startup_id).maybeSingle());if(s?.status!=='active')throw new HttpError(403,'Workspace unavailable');}
r.post('/refresh',wrap(async(req,res)=>{
 const raw=cookie(req,'bc_refresh');if(!/^[a-f0-9]{64}$/.test(raw))throw denied();
 const session=ok(await db.from('founder_sessions').select('*').eq('refresh_digest',digest(raw)).is('revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle());if(!session)throw denied();
 await activeUser({session:session.id,sub:session.user_id,sid:session.startup_id});
 const next=secret();const rotated=ok(await db.from('founder_sessions').update({refresh_digest:digest(next)}).eq('id',session.id).eq('refresh_digest',digest(raw)).is('revoked_at',null).gt('expires_at',new Date().toISOString()).select('id,expires_at').maybeSingle());if(!rotated)throw denied();
 setCookies(res,{id:session.user_id,startup_id:session.startup_id},rotated,next);res.json({success:true});
}));
r.post('/logout',wrap(async(req,res)=>{
 const raw=cookie(req,'bc_refresh');if(/^[a-f0-9]{64}$/.test(raw))ok(await db.from('founder_sessions').update({revoked_at:new Date().toISOString()}).eq('refresh_digest',digest(raw)).is('revoked_at',null));
 clearCookies(res);res.json({loggedOut:true});
}));

export default r;
