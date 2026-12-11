import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, activeUser } from '../../../core/middleware/auth.js';
import { db } from '../../../infrastructure/database/supabase.js';
import { wrap, ok, parse, HttpError } from '../../../shared/helpers.js';
import { requireGmail, authorization, codeVerifier, verifyState, tokenRequest, checkGrant, gmail, seal } from '../../../infrastructure/providers/gmail/client.js';

const r = Router();
const cookieName = 'bluecode_gmail_state';
const cookieOptions = () => ({
  path: '/api/mail/auth', httpOnly: true, sameSite: 'lax',
  secure: process.env.GOOGLE_REDIRECT_URI?.startsWith('https:'),
});
r.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  next();
});

r.post('/connect', requireAuth, (req, res) => {
  requireGmail();
  // Browser origins have already passed the application's CORS allowlist.
  const origin = req.get('Origin') || process.env.CORS_ORIGINS?.split(',')[0]?.trim();
  if (!origin) throw new HttpError(400, 'A frontend origin is required to connect Gmail.');
  const consent = authorization(req.user, origin);
  res.cookie(cookieName, consent.state, { ...cookieOptions(), maxAge: 600000 });
  res.json(consent);
});

r.get('/callback', (req, res, next) => {
  if (req.get('Authorization')) return requireAuth(req, res, next);
  next();
}, wrap(async (req, res) => {
  requireGmail();
  const state = parse(z.string().min(1).max(2000), req.query.state);
  const claims = verifyState(state, req.user);
  // Direct Google redirects have no Bearer header. Bind them to the initiating browser.
  if (!req.user && !req.headers.cookie?.split(/;\s*/).includes(cookieName + '=' + state)) {
    throw new HttpError(400, 'Start the Gmail connection again in this browser.');
  }
  res.clearCookie(cookieName, cookieOptions());
  if (req.query.error) throw new HttpError(400, 'Google authorization was declined.');
  const user = req.user || await activeUser(claims);
  const code = parse(z.string().trim().min(1).max(2000), req.query.code);
  const tokens = await tokenRequest({ code, code_verifier: codeVerifier(state), redirect_uri: process.env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' });
  checkGrant(tokens);
  const profile = await gmail(tokens.access_token, 'profile');
  const email = parse(z.string().email(), profile.emailAddress);
  ok(await db.from('mailbox_connections').upsert({ startup_id: user.startupId, provider: 'google', email,
    connected: true, gmail_refresh_cipher: seal(tokens.refresh_token, user.startupId), updated_at: new Date().toISOString() }));
  if (req.user) return res.json({ connected: true, email });
  res.redirect(303, new URL('/outreach', claims.origin).href);
}));

r.post('/disconnect', requireAuth, wrap(async (req, res) => {
  ok(await db.from('mailbox_connections').update({ connected: false, email: null, gmail_refresh_cipher: null, updated_at: new Date().toISOString() })
    .eq('startup_id', req.user.startupId).eq('provider', 'google'));
  res.clearCookie(cookieName, cookieOptions()).sendStatus(204);
}));
export default r;
