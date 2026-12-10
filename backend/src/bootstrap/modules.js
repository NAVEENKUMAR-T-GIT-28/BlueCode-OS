import founder from '../modules/founder/routes.js';
import auth from '../modules/auth/routes/index.js';
import workspace from '../modules/workspace/routes/index.js';
import startup from '../modules/startup/routes/index.js';
import icp from '../modules/icp/routes/index.js';
import prospects from '../modules/prospects/routes/index.js';
import tracking from '../modules/outreach/routes/tracking.js';
import discovery from '../modules/prospects/routes/discovery.js';
import outreach from '../modules/outreach/routes/index.js';
import followups from '../modules/followups/routes.js';
import dashboard from '../modules/dashboard/routes/index.js';
import mailAuth from '../modules/integrations/routes/mailAuth.js';
import integrations from '../modules/integrations/routes/index.js';
import admin from '../modules/admin/routes/index.js';
import adminAuth from '../modules/admin/routes/auth.js';
export const modules = [
  { path: '/auth', router: auth, rateLimit: 'auth' },
  { path: '/workspace', router: workspace },
  { path: '/', router: founder },
  { path: '/startup', router: startup },
  { path: '/icp', router: icp },
  { path: '/prospects', router: prospects },
  { path: '/mail/auth', router: mailAuth, rateLimit: 'auth' },
  { path: '/mail/track', router: tracking },
  // Older emails embed this public URL. Mount it before the authenticated outreach router.
  { path: '/outreach/track', router: tracking },
  { path: '/outreach', router: outreach },
  { path: '/admin/auth', router: adminAuth, rateLimit: 'auth' },
  { path: '/admin', router: admin },
  { path: '/', router: discovery },
  { path: '/follow-ups', router: followups },
  { path: '/', router: dashboard },
  { path: '/', router: integrations },
];

export function loadModules(app, limiters) {
  for (const module of modules) {
    const basePath = `/api${module.path}`;
    app.use(basePath, ...(module.rateLimit ? [limiters[module.rateLimit]] : []), module.router);
  }
}
