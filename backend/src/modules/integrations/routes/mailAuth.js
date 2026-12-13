import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, activeUser, cookie } from '../../../core/middleware/auth.js';
import { db } from '../../../infrastructure/database/supabase.js';
import { wrap, ok, parse, HttpError } from '../../../shared/helpers.js';
import { mailConfig, requireGmail, authorization, codeVerifier, verifyState, stateDigest, tokenRequest, checkGrant, revokeAuthorization, refreshAccessToken, gmail, seal, unseal } from '../../../infrastructure/providers/gmail/client.js';

const r = Router();
const cookieName = 'bluecode_gmail_state';
const cookieOptions = () => ({ path: '/api/mail/auth', httpOnly: true, sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production' || Boolean(process.env.GOOGLE_REDIRECT_URI?.startsWith('https:')) });
const transition = async (sid, action, payload = {}) => ok(await db.rpc('gmail_mailbox_transition', {sid, action, payload}));
const owner = requireRole('owner');
const csrf = (req, _res, next) => req.get('X-CSRF-Token') === 'bluecode-browser' ? next() : next(new HttpError(403, 'CSRF header required'));
r.use((_req, res, next) => { res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer'); next(); });

r.get('/status', requireAuth, owner, wrap(async (req, res) => {
  const row = ok(await db.from('mailbox_connections').select('connected,email,updated_at,reauth_required,revocation_id,revocation_acknowledged')
    .eq('startup_id', req.user.startupId).eq('provider', 'google').maybeSingle());
  res.json({ ...mailConfig(), connected: Boolean(row?.connected&&!row?.reauth_required), status:row?.revocation_id?(row.revocation_acknowledged?'revocation_review':'revocation_uncertain'):row?.reauth_required?'reauthorization_required':row?.connected?'connected':'disconnected', email: row?.email || null,
    updatedAt: row?.updated_at || null });
}));

r.post('/connect', csrf, requireAuth, owner, wrap(async (req, res) => {
  requireGmail();
  const origin = req.get('Origin'); // Application origin guard has already validated this.
  if (!origin) throw new HttpError(400, 'A frontend origin is required to connect Gmail.');
  const redirect = new URL(process.env.GOOGLE_REDIRECT_URI);
  if (redirect.username || redirect.password || redirect.search || redirect.hash ||
      !(redirect.protocol === 'https:' || (redirect.protocol === 'http:' && ['localhost','127.0.0.1'].includes(redirect.hostname))) ||
      !(redirect.pathname === '/api/mail/auth/callback' || (redirect.pathname === '/oauth/gmail/callback' && redirect.origin === origin))) {
    throw new HttpError(503, 'Gmail callback configuration is invalid.');
  }
  const consent = authorization(req.user, origin);
  if (!await transition(req.user.startupId,'begin',{founder_id:req.user.id,session_id:req.user.sessionId,state_hash:stateDigest(consent.state),origin}))
    throw new HttpError(409,'A Gmail connection attempt is already in progress.');
  res.cookie(cookieName, consent.state, { ...cookieOptions(), maxAge: 600000 });
  res.json(consent);
}));

r.get('/callback', requireAuth, owner, wrap(async (req, res) => {
  requireGmail();
  const state = parse(z.string().min(1).max(2000), req.query.state);
  const claims = verifyState(state, req.user);
  if (cookie(req, cookieName) !== state) throw new HttpError(400, 'Start the Gmail connection again in this browser.');
  const allowed = (process.env.CORS_ORIGINS || '').split(',').map(v => v.trim());
  if (!allowed.includes(claims.origin)) throw new HttpError(403, 'Gmail connection origin is no longer allowed.');
  const binding={founder_id:claims.sub,session_id:claims.session,state_hash:stateDigest(state),origin:claims.origin};
  if (!await transition(claims.sid,'consume',binding)) throw new HttpError(400,'Gmail connection state is expired or has already been used.');
  try {
  res.clearCookie(cookieName, cookieOptions());
  if (req.query.error) throw new HttpError(400, 'Google authorization was declined.');
  const code = parse(z.string().trim().min(1).max(2000), req.query.code);
  const tokens = await tokenRequest({ code, code_verifier: codeVerifier(state), redirect_uri: process.env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' });
  checkGrant(tokens);
  const profile = await gmail(tokens.access_token, 'profile');
  const email = parse(z.string().email(), profile.emailAddress);
  const user = await activeUser(claims); // Recheck session after external requests.
  if (user.role !== 'owner') throw new HttpError(403, 'Forbidden');
  const existing=ok(await db.from('mailbox_connections').select('email,connected,gmail_refresh_cipher').eq('startup_id',user.startupId).eq('provider','google').maybeSingle());
  if(existing?.email&&existing.email.toLowerCase()!==email.toLowerCase())throw new HttpError(409,'This workspace is associated with a different Gmail identity. Contact support before replacing its historical mailbox.');
  let refreshToken=tokens.refresh_token;
  if(!refreshToken){
    if(!existing?.connected||existing.email?.toLowerCase()!==email.toLowerCase()||!existing.gmail_refresh_cipher)throw new HttpError(400,'Google did not provide a refresh token. Revoke BlueCode access in Google settings and reconnect.');
    const prior=unseal(existing.gmail_refresh_cipher,user.startupId);
    const refreshed=await refreshAccessToken(prior);
    const priorProfile=await gmail(refreshed.access_token,'profile');
    if(priorProfile.emailAddress?.toLowerCase()!==email.toLowerCase()) throw new HttpError(409,'Stored authorization belongs to a different mailbox.');
    refreshToken=refreshed.refresh_token || prior;
  }
  if (!await transition(user.startupId,'finish',{...binding,email,expected_cipher:existing?.gmail_refresh_cipher??null,cipher:seal(refreshToken,user.startupId)}))
    throw new HttpError(409,'Mailbox connection changed. Start again in Settings.');
  if (req.get('X-CSRF-Token') === 'bluecode-browser') return res.json({ connected: true, email });
  res.redirect(303, new URL('/settings', claims.origin).href);
  } finally { await transition(claims.sid,'cancel',binding); }
}));

r.post('/disconnect', csrf, requireAuth, owner, wrap(async (req, res) => {
  const sid=req.user.startupId;
  const previous=ok(await db.from('mailbox_connections').select('gmail_refresh_cipher')
    .eq('startup_id',sid).eq('provider','google').maybeSingle());
  const expected_cipher=previous?.gmail_refresh_cipher??null;
  const operation=randomUUID();
  if (!await transition(sid,'disconnect',{operation,expected_cipher})) throw new HttpError(409,'Mailbox changed. Refresh Settings.');
  res.clearCookie(cookieName,cookieOptions());
  if(expected_cipher){
    try{
      await revokeAuthorization(unseal(expected_cipher,sid));
      if(!await transition(sid,'ack_revoke',{operation})) return res.sendStatus(202);
    }catch{ return res.sendStatus(202); }
  }
  res.sendStatus(204);
}));
export default r;
