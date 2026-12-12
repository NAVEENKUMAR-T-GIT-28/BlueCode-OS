// Only explicitly completed modules may be mounted. Legacy routers remain on disk.
import auth from '../modules/auth/routes/index.js';
import onboarding from '../modules/founder/onboarding.js';
import icp from '../modules/icp/routes/index.js';
export const modules = Object.freeze([{path:'/auth',router:auth,rateLimit:'auth'},{path:'',router:onboarding},{path:'/icp',router:icp}]);
export function loadModules(app, limiters) {
  for (const module of modules) {
    app.use(`/api${module.path}`, ...(module.rateLimit ? [limiters[module.rateLimit]] : []), module.router);
  }
}
