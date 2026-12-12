import { Router } from 'express';
import { wrap } from '../../../shared/helpers.js';
import { getAdminOverview } from '../services/overview.js';

const r = Router();
r.get('/usage', wrap(async (_req, res) => {
  const data = await getAdminOverview();
  res.json({ aiUsage: data.aiUsage, apiUsage: data.apiUsage, trendByRange: data.trendByRange, featureUsage: data.featureUsage, summary: data.dashboardSummary });
}));
r.get('/prospect-activity', wrap(async (_req, res) => res.json({ data: (await getAdminOverview()).prospectActivity })));
r.get('/email-activity', wrap(async (_req, res) => res.json({ data: (await getAdminOverview()).emailActivity })));
export default r;
