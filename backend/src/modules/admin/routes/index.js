import { Router } from 'express';
import { requireSuperAdmin } from '../../../core/middleware/adminAuth.js';
import projections from './projections.js';

const r = Router();
r.use(requireSuperAdmin);
r.use(projections);
export default r;
