import jwt from 'jsonwebtoken';
import {createHash, randomBytes} from 'node:crypto';
import {HttpError} from '../errors/HttpError.js';
import {db} from '../../infrastructure/database/supabase.js';
import {ok} from '../../shared/helpers.js';
const issuer=process.env.JWT_ISSUER || 'bluecode-os-api';
const audience=process.env.JWT_AUDIENCE || 'bluecode-os-client';
export const digest=value=>createHash('sha256').update(value).digest('hex');
export const secret=()=>randomBytes(32).toString('hex');
export const cookie=(req,name)=>{const matches=(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='));return matches.length===1?matches[0].slice(name.length+1):'';};
const options={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/api'};
export const signToken=(user,session)=>jwt.sign({sid:user.startup_id,session:session.id},process.env.JWT_SECRET,{subject:user.id,expiresIn:'15m',issuer,audience,algorithm:'HS256'});
export function setCookies(res,user,session,refresh){res.cookie('bc_access',signToken(user,session),{...options,maxAge:900000});res.cookie('bc_refresh',refresh,{...options,maxAge:Math.max(0,Date.parse(session.expires_at)-Date.now())});}
export function clearCookies(res){for(const name of ['bc_access','bc_refresh'])res.clearCookie(name,options);}
export const denied=()=>new HttpError(401,'Authentication required',undefined,'AUTH_REQUIRED');
export async function activeUser(claims){
 const session=ok(await db.from('founder_sessions').select('id,user_id,startup_id,expires_at,revoked_at').eq('id',claims.session).eq('user_id',claims.sub).eq('startup_id',claims.sid).maybeSingle());
 if(!session||session.revoked_at||Date.parse(session.expires_at)<=Date.now())throw denied();
 const user=ok(await db.from('users').select('id,startup_id,role').eq('id',claims.sub).eq('startup_id',claims.sid).maybeSingle());
 if(!user)throw denied();
 const startup=ok(await db.from('startups').select('status').eq('id',user.startup_id).maybeSingle());
 if(!startup||startup.status!=='active')throw new HttpError(403,'Workspace unavailable',undefined,'WORKSPACE_SUSPENDED');
 return {id:user.id,startupId:user.startup_id,role:user.role,sessionId:session.id};
}
export async function requireAuth(req,res,next){try{let claims;try{claims=jwt.verify(cookie(req,'bc_access'),process.env.JWT_SECRET,{issuer,audience,algorithms:['HS256']});if(!claims.sub||!claims.sid||!claims.session)throw denied();}catch{throw denied();}req.user=await activeUser(claims);next();}catch(e){next(e);}}
// Applied after session verification on Founder profile, subscription and ICP writes.
export function requireFounderWrite(req,res,next){
 if(['GET','HEAD','OPTIONS'].includes(req.method))return next();
 if(req.user?.role!=='owner')return next(new HttpError(403,'Forbidden'));
 if(req.get('X-CSRF-Token')!=='bluecode-browser')return next(new HttpError(403,'CSRF header required'));
 next();
}
export const requireRole=(...roles)=>(req,res,next)=>req.user&&roles.includes(req.user.role)?next():next(new HttpError(403,'Forbidden'));
