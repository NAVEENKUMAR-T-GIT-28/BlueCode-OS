import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../../infrastructure/database/supabase.js';
import { HttpError, mapDatabaseError, parse, wrap } from '../../../shared/helpers.js';
import { recordAdminAudit } from '../../../core/middleware/adminAuth.js';
import { getAdminOverview } from '../services/overview.js';

const r = Router();
const statusSchema = z.object({ status: z.enum(['active', 'suspended']) });
const subscriptionSchema = z.object({
  status: z.enum(['trialing', 'active', 'expired', 'cancelled']).optional(),
  planCode: z.string().min(1).optional(),
  endsAt: z.string().datetime().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0);

r.get('/startups', wrap(async (_req, res) => res.json({ data: (await getAdminOverview()).startups })));
r.patch('/startups/:id/status', wrap(async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) throw new HttpError(400, 'Invalid startup ID', undefined, 'VALIDATION_ERROR');
  const { status } = parse(statusSchema, req.body);
  const { data, error } = await db.from('startups').update({ status }).eq('id', req.params.id)
    .select('id,company_name,status').maybeSingle();
  if (error) throw mapDatabaseError(error, 'Could not update startup status');
  if (!data) throw new HttpError(404, 'Startup not found', undefined, 'RESOURCE_NOT_FOUND');
  await recordAdminAudit(req, `startup.${status}`, 'startup', data.id, { status });
  res.json({ data });
}));
r.get('/subscriptions', wrap(async (_req, res) => res.json({ data: (await getAdminOverview()).subscriptions })));
r.patch('/subscriptions/:id', wrap(async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) throw new HttpError(400, 'Invalid subscription ID', undefined, 'VALIDATION_ERROR');
  const input = parse(subscriptionSchema, req.body);
  if (input.planCode !== undefined) {
    const { data, error } = await db.from('plans').select('code').eq('code', input.planCode).maybeSingle();
    if (error) throw mapDatabaseError(error, 'Could not validate plan code');
    if (!data) throw new HttpError(400, 'Unknown plan code', undefined, 'VALIDATION_ERROR');
  }
  const patch = Object.fromEntries([['status', input.status], ['plan_code', input.planCode], ['ends_at', input.endsAt]].filter(([, value]) => value !== undefined));
  const { data, error } = await db.from('subscriptions').update(patch).eq('id', req.params.id)
    .select('id,startup_id,plan_code,status,ends_at').maybeSingle();
  if (error) throw mapDatabaseError(error, 'Could not update subscription');
  if (!data) throw new HttpError(404, 'Subscription not found', undefined, 'RESOURCE_NOT_FOUND');
  await recordAdminAudit(req, 'subscription.updated', 'subscription', data.id, patch);
  res.json({ data });
}));
export default r;
