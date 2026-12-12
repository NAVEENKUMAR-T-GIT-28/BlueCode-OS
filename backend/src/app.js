import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { requestContext } from './core/middleware/requestContext.js';
import { errorHandler } from './core/middleware/errorHandler.js';
import { notFound } from './core/middleware/notFound.js';
import { originGuard } from './core/middleware/originGuard.js';
import { checkReadiness } from './core/readiness.js';
import { loadModules } from './bootstrap/modules.js';
import { db } from './infrastructure/database/supabase.js';
export function createApp(config, database = db) {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(requestContext, helmet());
  const origins = config.corsOrigins || [];
  app.use(originGuard(origins));
  app.use(cors({origin: origins, credentials:true, methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'], allowedHeaders:['Content-Type','X-CSRF-Token','X-Request-ID'], exposedHeaders:['X-Request-ID'], maxAge:600}));
  const limiter = limit => rateLimit({windowMs:900000,limit,standardHeaders:'draft-7',legacyHeaders:false,handler:(req,res)=>res.status(429).json({success:false,error:'Too many requests',code:'RATE_LIMITED',requestId:req.id})});
  app.use('/api',limiter(config.apiRateLimit || 300));
  app.use(express.json({limit:'3mb',strict:true}));
  app.get('/api/health', (_req,res)=>res.json({success:true,status:'ok',service:'bluecode-os-api'}));
  app.get('/api/ready', async (_req,res,next)=>{
    try { await checkReadiness(database); res.json({success:true,status:'ready',dependencies:{supabase:'connected',schema:'current',plans:'verified'}}); }
    catch(error) { next(Object.assign(new Error('Database readiness check failed'),{status:503,code:error.code || 'DEPENDENCY_UNAVAILABLE'})); }
  });
  app.get('/openapi.json', (_req,res)=>res.json({openapi:'3.0.3',info:{title:'BlueCode OS Core API',version:'2.0.0'},paths:{'/api/health':{get:{responses:{200:{description:'Healthy'}}}},'/api/ready':{get:{responses:{200:{description:'Ready'},503:{description:'Not ready'}}}}}}));
  loadModules(app,{auth:limiter(config.authRateLimit || 20)});
  app.use(notFound,errorHandler);
  return app;
}
