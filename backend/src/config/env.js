const required = ['JWT_SECRET', 'ADMIN_JWT_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
export function loadConfig() {
  for (const key of required) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
  const jwtSecret = process.env.JWT_SECRET.trim();
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  if (/replace-with|change-me|placeholder|your_secret/i.test(jwtSecret)) throw new Error('JWT_SECRET still contains a template value. Set a unique random secret in backend/.env.');
  const adminJwtSecret = process.env.ADMIN_JWT_SECRET.trim();
  if (adminJwtSecret === jwtSecret) throw new Error('Use separate Founder and Admin signing secrets');
  if (adminJwtSecret.length < 32) throw new Error('ADMIN_JWT_SECRET must contain at least 32 characters');
  if (/replace-with|change-me|placeholder|your_secret/i.test(adminJwtSecret)) throw new Error('ADMIN_JWT_SECRET still contains a template value. Set a separate random secret in backend/.env.');
  if (!['GMAIL_API','AMAZON_SES'].includes(process.env.EMAIL_PROVIDER || 'GMAIL_API')) {
    throw new Error('EMAIL_PROVIDER must be GMAIL_API or AMAZON_SES');
  }
  const nodeEnv = process.env.NODE_ENV || 'development';
  if (!['development','test','production'].includes(nodeEnv)) throw new Error('Invalid NODE_ENV');
  const trackingUrl = process.env.PUBLIC_TRACKING_URL;
  if (trackingUrl) {
    const httpsOrigin = /^https:\/\/[a-z\d.-]+(:\d+)?\/?$/i.test(trackingUrl);
    const localHttp = nodeEnv === 'development' &&
      /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/i.test(trackingUrl);
    if ((!httpsOrigin && !localHttp) || !URL.canParse(trackingUrl)) {
      throw new Error('PUBLIC_TRACKING_URL must be an HTTPS origin. Development also accepts HTTP on localhost or 127.0.0.1.');
    }
  }
  let supabaseUrl;
  try { supabaseUrl = new URL(process.env.SUPABASE_URL); } catch { throw new Error('SUPABASE_URL must be a valid URL'); }
  if (!['https:', 'http:'].includes(supabaseUrl.protocol)) throw new Error('SUPABASE_URL must use HTTP or HTTPS');
  const supabaseConfigured = !/your[-_]project|example\.com|placeholder/i.test(supabaseUrl.hostname) &&
    !/^your_|placeholder|replace-with/i.test(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const origins = (process.env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
  for (const origin of origins) {
    let url; try { url = new URL(origin); } catch { throw new Error('Invalid CORS origin'); }
    if (url.origin !== origin || !['http:','https:'].includes(url.protocol) || (nodeEnv === 'production' && url.protocol !== 'https:')) throw new Error('CORS_ORIGINS must contain exact allowed origins');
  }
  if (nodeEnv === 'production' && (supabaseUrl.protocol !== 'https:' || !supabaseConfigured || !origins.length)) throw new Error('Production requires HTTPS Supabase and explicit CORS origins');
  const positive = (key, fallback) => { const value = Number(process.env[key] || fallback); if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid ${key}`); return value; };
  const port = Number(process.env.PORT || 4000);
  if (nodeEnv === 'development') {
    if (port !== 4000) throw new Error('Development API requires PORT=4000');
    for (const origin of origins) {
      const url = new URL(origin);
      if (['localhost','127.0.0.1','[::1]'].includes(url.hostname) && !['5173','5174','4000'].includes(url.port) && !['http://127.0.0.1:5172','http://localhost:5172'].includes(origin))
        throw new Error('Development CORS origins require frontend 5173, Next.js HTTP origin on localhost or 127.0.0.1:5172, or API 4000');
    }
    if (process.env.GOOGLE_REDIRECT_URI) {
      const url = new URL(process.env.GOOGLE_REDIRECT_URI);
      if (['localhost','127.0.0.1','[::1]'].includes(url.hostname) &&
          !['5173/oauth/gmail/callback','4000/api/mail/auth/callback'].includes(url.port+url.pathname) &&
          !((process.env.HOST||'0.0.0.0')==='127.0.0.1' && url.href==='http://127.0.0.1:5172/oauth/gmail/callback'))
        throw new Error('Check the development Gmail redirect port and path');
    }
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535');
  return Object.freeze({
    apiRateLimit: positive('API_RATE_LIMIT',300),
    authRateLimit: positive('AUTH_RATE_LIMIT',20),
    host: process.env.HOST || '0.0.0.0',
    port,
    nodeEnv,
    corsOrigins: origins,
    trustProxy: process.env.TRUST_PROXY === 'true',
    jwtSecret,
    adminJwtSecret,
    supabaseUrl: supabaseUrl.toString().replace(/\/$/, ''),
    supabaseConfigured,
  });
}
