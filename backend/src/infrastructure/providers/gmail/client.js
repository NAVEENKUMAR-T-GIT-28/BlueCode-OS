import { createHash, createHmac, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { HttpError } from '../../../core/errors/HttpError.js';

const scopes = ['gmail.send', 'gmail.readonly'].map(s => 'https://www.googleapis.com/auth/' + s);
export function mailConfig() {
  const mode = process.env.EMAIL_PROVIDER || 'GMAIL_API';
  const configured = mode === 'GMAIL_API' && Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REDIRECT_URI && /^[a-f\d]{64}$/i.test(process.env.TOKEN_ENCRYPTION_KEY || ''));
  return { mode, configured };
}
export function requireGmail() {
  const { mode, configured } = mailConfig();
  if (mode === 'AMAZON_SES') throw new HttpError(501, 'Amazon SES is coming soon.');
  if (!configured) throw new HttpError(503, 'Configure Gmail OAuth in the backend environment.');
}
export const codeVerifier = state => createHmac('sha256', process.env.JWT_SECRET)
  .update('gmail-pkce:' + state).digest('base64url');
export const stateDigest = state => createHash('sha256').update(state).digest('hex');

export function authorization(user, origin) {
  const state = jwt.sign({ sid: user.startupId, session: user.sessionId, origin, nonce: randomBytes(24).toString('hex') }, process.env.JWT_SECRET,
    { algorithm: 'HS256', audience: 'gmail-connect', subject: String(user.id), expiresIn: '10m' });
  const query = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(codeVerifier(state)).digest('base64url'),
    response_type: 'code', access_type: 'offline', prompt: 'consent', scope: scopes.join(' '), state });
  return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + query, state };
}
export function verifyState(state, user) {
  try {
    const payload = jwt.verify(state, process.env.JWT_SECRET, { algorithms: ['HS256'], audience: 'gmail-connect' });
    if (!payload.sid || !payload.sub || !payload.session || !user || payload.sub !== user.id || payload.sid !== user.startupId || payload.session !== user.sessionId) throw new Error();
    return payload;
  } catch { throw new HttpError(400, 'Gmail connection expired. Start again in Settings.'); }
}
function key() { return Buffer.from(process.env.TOKEN_ENCRYPTION_KEY, 'hex'); }
export function seal(token, startupId) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(startupId));
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}
export function unseal(value, startupId) {
  const data = Buffer.from(value, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(startupId));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
}
async function google(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  if (!response.ok) {
    const error = new HttpError(502, 'Google declined the request. Check mailbox permissions and quota.');
    error.providerStatus = response.status;
    const body = await response.json().catch(()=>null);
    if (['invalid_grant','invalid_client','temporarily_unavailable','server_error'].includes(body?.error)) error.providerCode=body.error;
    throw error;
  }
  return response.json();
}
export const tokenRequest = fields => google('https://oauth2.googleapis.com/token', {
  method: 'POST', body: new URLSearchParams({ ...fields, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET })
});
export function checkGrant(tokens) {
  if (!scopes.every(s => tokens.scope?.split(' ').includes(s))) {
    throw new HttpError(400, 'Reconnect Gmail and grant both send and read permissions.');
  }
}
const refreshes = new Map();
export async function refreshAccessToken(refreshToken) {
  const key = stateDigest(refreshToken);
  if (refreshes.has(key)) return refreshes.get(key);
  const pending = tokenRequest({grant_type:'refresh_token',refresh_token:refreshToken}).catch(error=>{
    if(error.providerCode==='invalid_grant')error.code='GMAIL_REAUTH_REQUIRED';
    throw error;
  }).then(tokens=>{
    if (!tokens.access_token) throw new HttpError(502,'Google did not return a mailbox access token.');
    return tokens;
  }).finally(()=>refreshes.delete(key));
  refreshes.set(key,pending);
  return pending;
}
export function requireTestRecipient(recipient,env=process.env) {
  if(env.BC_LIVE_PROVIDERS==='1' && (!env.BC_TEST_RECIPIENT || recipient!==env.BC_TEST_RECIPIENT))
    throw new HttpError(403,'Local delivery requires an explicitly authorized test recipient.');
}
export function gmailDirectCost(env=process.env){
  if(env.EMAIL_PROVIDER!=='GMAIL_API'||!env.GOOGLE_CLIENT_ID||
    env.GMAIL_VERIFIED_ZERO_COST_CLIENT_ID!==env.GOOGLE_CLIENT_ID)
    throw new HttpError(503,'Gmail pricing must be verified for this configuration.');
  return 0;
}
export async function revokeAuthorization(refreshToken) {
  const response=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({token:refreshToken}),signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw new HttpError(502,'Google could not revoke mailbox authorization.');
}
export const gmail = (token, path, body) => google('https://gmail.googleapis.com/gmail/v1/users/me/' + path, {
  headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  ...(body && { method: 'POST', body: JSON.stringify(body) })
});
