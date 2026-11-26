import { Router } from 'express';
import { wrap } from '../../../shared/helpers.js';
import { getAdminOverview } from '../services/overview.js';

const r = Router();
r.get('/audit-events', wrap(async (_req, res) => res.json({ data: (await getAdminOverview()).auditEvents })));
export default r;
