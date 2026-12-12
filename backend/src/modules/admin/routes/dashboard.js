import { Router } from 'express';
import { wrap } from '../../../shared/helpers.js';
import { getAdminOverview } from '../services/overview.js';

const r = Router();
r.get('/overview', wrap(async (_req, res) => res.json(await getAdminOverview())));
r.get('/dashboard', wrap(async (_req, res) => {
  const overview = await getAdminOverview();
  res.json({ summary: overview.dashboardSummary, activity: overview.userActivity.slice(0, 8), trendByRange: overview.trendByRange, featureUsage: overview.featureUsage });
}));
export default r;
