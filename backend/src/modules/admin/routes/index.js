import { Router } from 'express';
import { requireSuperAdmin } from '../../../core/middleware/adminAuth.js';
import audit from './audit.js';
import dashboard from './dashboard.js';
import monitoring from './monitoring.js';
import startups from './startups.js';

const r = Router();
r.use(requireSuperAdmin);
r.use(dashboard);
r.use(startups);
r.use(monitoring);
r.use(audit);
export default r;
