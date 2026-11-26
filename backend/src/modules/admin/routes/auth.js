import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../../../infrastructure/database/supabase.js';
import { HttpError, mapDatabaseError, ok, parse, wrap } from '../../../shared/helpers.js';
import { adminJwtAudience, adminJwtIssuer, recordAdminAudit, requireSuperAdmin, signAdminToken } from '../../../core/middleware/adminAuth.js';
import jwt from 'jsonwebtoken';

const r = Router();
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(128) });
const DUMMY_HASH = bcrypt.hash('not-a-real-admin-password', 12);

r.post('/login', wrap(async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const { data: admin, error } = await db.from('admin_users')
    .select('id,name,email,password_hash,role,is_active,token_version')
    .eq('email', email).maybeSingle();
  if (error) throw mapDatabaseError(error, 'Administrator sign-in is unavailable');
  const passwordHash = admin?.password_hash || await DUMMY_HASH;
  const passwordMatches = await bcrypt.compare(password, passwordHash);
  if (!admin || !admin.is_active || admin.role !== 'super_admin' || !passwordMatches) {
    throw new HttpError(401, 'Invalid administrator email or password', undefined, 'ADMIN_INVALID_CREDENTIALS');
  }

  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const token = signAdminToken(admin, sessionId);
  const verified = jwt.verify(token, process.env.ADMIN_JWT_SECRET, { algorithms: ['HS256'], issuer: adminJwtIssuer, audience: adminJwtAudience });
  const updated = await db.from('admin_users').update({ last_login_at: new Date().toISOString() }).eq('id', admin.id);
  if (updated.error) throw mapDatabaseError(updated.error, 'Administrator sign-in is unavailable');
  ok(await db.from('admin_sessions').insert({
    id: sessionId, admin_user_id: admin.id, token_version: admin.token_version,
    expires_at: expiresAt, ip: req.ip || null, user_agent: req.get('user-agent')?.slice(0, 1000) || null,
  }), 'Administrator session could not be created');
  req.admin = { id: admin.id, name: admin.name, email: admin.email, role: admin.role };
  await recordAdminAudit(req, 'admin.auth.login');
  res.json({ token, expiresAt: new Date(verified.exp * 1000).toISOString(), user: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } });
}));

r.get('/me', requireSuperAdmin, (req, res) => res.json({ user: req.admin }));

r.post('/logout', requireSuperAdmin, wrap(async (req, res) => {
  const { error } = await db.from('admin_sessions').update({ revoked_at: new Date().toISOString() })
    .eq('id', req.admin.sessionId).is('revoked_at', null);
  if (error) throw mapDatabaseError(error, 'Could not end administrator session');
  await recordAdminAudit(req, 'admin.auth.logout');
  res.json({ loggedOut: true });
}));

export default r;
