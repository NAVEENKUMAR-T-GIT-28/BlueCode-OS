// Only explicitly completed modules may be mounted. Legacy routers remain on disk.
import {analytics} from '../modules/founder/reads.js';
import followups from '../modules/followups/routes.js';
import outreach from '../modules/outreach/routes/index.js';
import tracking from '../modules/outreach/routes/tracking.js';
import discovery, { projections } from '../modules/prospects/routes/discovery.js';
import mailAuth from '../modules/integrations/routes/mailAuth.js';
import auth from '../modules/auth/routes/index.js';
import onboarding from '../modules/founder/onboarding.js';
import icp from '../modules/icp/routes/index.js';
export const modules = Object.freeze([{path:'',router:analytics},{path:'/follow-ups',router:followups},{path:'/mail/track',router:tracking},{path:'/outreach/track',router:tracking},{path:'/outreach',router:outreach},{path:'/auth',router:auth,rateLimit:'auth'},{path:'/mail/auth',router:mailAuth,rateLimit:'auth'},{path:'',router:onboarding},{path:'/icp',router:icp},{path:'/prospects',router:discovery},{path:'',router:projections}]);
export function loadModules(app, limiters) {
  for (const module of modules) {
    app.use(`/api${module.path}`, ...(module.rateLimit ? [limiters[module.rateLimit]] : []), module.router);
  }
}
