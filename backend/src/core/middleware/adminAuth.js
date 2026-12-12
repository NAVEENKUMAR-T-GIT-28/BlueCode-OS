import jwt from 'jsonwebtoken';
import { HttpError } from '../errors/HttpError.js';
import { db } from '../../infrastructure/database/supabase.js';
import { mapDatabaseError } from '../../shared/helpers.js';

const issuer = 'bluecode-os-admin-api';
const audience = 'bluecode-os-admin-console';

export function signAdminToken(admin, sessionId, secret = process.env.ADMIN_JWT_SECRET) {
  return jwt.sign(
    { typ: 'admin', role: 'super_admin', ver: admin.token_version },
    secret,
    { subject: String(admin.id), jwtid: sessionId, expiresIn: '8h', issuer, audience, algorithm: 'HS256' },
  );
}

export async function requireSuperAdmin(req, _res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return next(new HttpError(401, 'Administrator sign-in required', undefined, 'ADMIN_AUTH_REQUIRED'));
  let claims;
  try {
    claims = jwt.verify(header.slice(7).trim(), process.env.ADMIN_JWT_SECRET, { algorithms: ['HS256'], issuer, audience });
    if (!Number.isFinite(claims.exp) || claims.typ !== 'admin' || claims.role !== 'super_admin' || !claims.sub || !claims.jti) throw new Error('Invalid administrator token');
  } catch {
    return next(new HttpError(401, 'Administrator session is invalid or expired', undefined, 'ADMIN_AUTH_INVALID'));
  }

  try {
    const [{ data: admin, error: adminError }, { data: session, error: sessionError }] = await Promise.all([
      db.from('admin_users').select('id,name,email,role,is_active,token_version').eq('id', claims.sub).maybeSingle(),
      db.from('admin_sessions').select('id,admin_user_id,token_version,expires_at,revoked_at')
        .eq('id', claims.jti).eq('admin_user_id', claims.sub).maybeSingle(),
    ]);
    if (adminError) throw mapDatabaseError(adminError, 'Administrator authorization failed');
    if (sessionError) throw mapDatabaseError(sessionError, 'Administrator session validation failed');
    if (!admin || !admin.is_active || admin.role !== 'super_admin' || Number(admin.token_version) !== Number(claims.ver)) {
      throw new HttpError(401, 'Administrator account is disabled or changed', undefined, 'ADMIN_AUTH_INVALID');
    }
    if (!session || session.revoked_at || Date.parse(session.expires_at) <= Date.now() || Number(session.token_version) !== Number(admin.token_version)) {
      throw new HttpError(401, 'Administrator session has ended', undefined, 'ADMIN_SESSION_EXPIRED');
    }
    req.admin = { id: admin.id, name: admin.name, email: admin.email, role: admin.role, sessionId: session.id };
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function recordAdminAudit(req, action, resourceType = null, resourceId = null, details = {}) {
  const { error } = await db.from('admin_audit_events').insert({
    admin_user_id: req.admin?.id || null,
    action,
    resource_type: resourceType,
    resource_id: resourceId == null ? null : String(resourceId),
    details,
    ip: req.ip || null,
    user_agent: req.get('user-agent')?.slice(0, 1000) || null,
  });
  if (error) throw mapDatabaseError(error, 'Could not record administrator audit event');
}

export { issuer as adminJwtIssuer, audience as adminJwtAudience };
