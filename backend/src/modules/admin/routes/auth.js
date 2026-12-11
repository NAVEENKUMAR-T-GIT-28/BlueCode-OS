import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../../../infrastructure/database/supabase.js';
import { HttpError, mapDatabaseError, ok, parse, wrap } from '../../../shared/helpers.js';
import { adminJwtAudience, adminJwtIssuer, requireSuperAdmin, signAdminToken } from '../../../core/middleware/adminAuth.js';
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
  const started=ok(await db.rpc('admin_start_session',{operator_id:admin.id,expected_version:admin.token_version,new_session:sessionId,until_at:expiresAt,correlation:req.id}));
  if(!started)throw new HttpError(401,'Invalid administrator email or password');
  res.json({ token, expiresAt: new Date(verified.exp * 1000).toISOString(), user: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } });
}));

r.get('/me', requireSuperAdmin, (req, res) => res.json({ user: req.admin }));

r.post('/logout', requireSuperAdmin, wrap(async (req, res) => {
  await endSession(req,req.admin.sessionId);
  res.json({ loggedOut: true });
}));

r.get('/sessions',requireSuperAdmin,wrap(async(req,res)=>{
  const data=ok(await db.from('admin_sessions').select('id,created_at,expires_at,revoked_at')
    .eq('admin_user_id',req.admin.id).order('created_at',{ascending:false}).order('id').limit(100));
  res.json({data});
}));
r.delete('/sessions/:id',requireSuperAdmin,wrap(async(req,res)=>{
  const id=parse(z.string().uuid(),req.params.id);
  await endSession(req,id);
  res.status(204).end();
}));
async function endSession(req,id){
 const ended=ok(await db.rpc('admin_end_session',{operator_id:req.admin.id,calling_session:req.admin.sessionId,target_session:id,correlation:req.id}));
 if(!ended)throw new HttpError(404,'Active session not found');
}
export default r;
