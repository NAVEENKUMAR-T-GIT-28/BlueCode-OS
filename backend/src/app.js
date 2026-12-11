import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { apiReference } from '@scalar/express-api-reference';
import { requestContext } from './core/middleware/requestContext.js';
import { errorHandler } from './core/middleware/errorHandler.js';
import { notFound } from './core/middleware/notFound.js';
import { loadModules } from './bootstrap/modules.js';
import { openApiSpec } from './docs-openapi.js';
import { db } from './infrastructure/database/supabase.js';

export function createApp(config) {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(requestContext);
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://cdn.jsdelivr.net'],
        scriptSrcElem: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", '*'],
      },
    },
  }));
  const adminOrigins=(process.env.ADMIN_CORS_ORIGINS || '').split(',').map(v=>v.trim()).filter(Boolean);
  app.use('/api/admin',(req,_res,next)=>{
    const origin=req.get('origin');
    if (!origin || adminOrigins.includes(origin)) return next();
    return next(Object.assign(new Error('Administrator origin denied'),{status:403,code:'CORS_ORIGIN_DENIED'}));
  });
  app.use((req,_res,next)=>{
    if (!req.path.startsWith('/api/admin/') && req.path.startsWith('/api/') && adminOrigins.includes(req.get('origin')))
      return next(Object.assign(new Error('Founder origin required'),{status:403,code:'CORS_ORIGIN_DENIED'}));
    next();
  });
  app.use(cors({
    origin(origin, callback) {
      if (!origin || config.corsOrigins.includes(origin) || adminOrigins.includes(origin)) return callback(null, true);
      // In development, allow localhost/127.0.0.1 (e.g. Scalar docs at :4000, Vite at :5173, etc.)
      if (config.nodeEnv !== 'production') {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);

      }
      return callback(Object.assign(new Error('Origin not allowed by CORS'), { status: 403, code: 'CORS_ORIGIN_DENIED' }));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    credentials: true,
    exposedHeaders: ['X-Request-ID', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
    maxAge: 600,
  }));
  app.use(express.json({ limit: '3mb', strict: true }));
  app.use(express.urlencoded({ extended: false, limit: '3mb' }));

  const globalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.API_RATE_LIMIT || 300), standardHeaders: 'draft-7', legacyHeaders: false, handler: (req, res) => res.status(429).json({ success: false, error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED', requestId: req.id }) });
  const authLimiter = rateLimit({
    // Page bootstrap is a protected read and already uses the global API limit.
    skip: req => (req.baseUrl === '/api/admin/auth' && req.path !== '/login') || (req.method === 'GET' && req.baseUrl === '/api/auth' && req.path === '/me'),
    windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_RATE_LIMIT || 20), standardHeaders: 'draft-7', legacyHeaders: false, handler: (req, res) => res.status(429).json({ success: false, error: 'Too many authentication attempts. Please try again later.', code: 'AUTH_RATE_LIMITED', requestId: req.id }) });

  app.get('/favicon.ico', (_req, res) => res.status(204).end());
  app.get('/api/health', (_req, res) => res.json({ success: true, status: 'ok', service: 'bluecode-os-api' }));
  app.get('/api/ready', async (_req, res, next) => {
    try {
      const checks = await Promise.all([
        db.from('startups').select('id', { head: true }).limit(1),
        db.from('legal_acceptances').select('id', { head: true }).limit(1),
        db.from('mailbox_connections').select('startup_id', { head: true }).limit(1),
        db.from('mail_messages').select('id', { head: true }).limit(1),
        db.from('documents').select('id', { head: true }).limit(1),
        db.from('admin_users').select('id', { head: true }).limit(1),
        db.from('admin_sessions').select('id', { head: true }).limit(1),
        db.from('admin_audit_events').select('id', { head: true }).limit(1),
        db.rpc('bluecode_schema_version'),
        db.from('founder_prospect_cards').select('id', { head: true }).limit(1)
      ]);
      const failed = checks.find((result) => result.error);
      if (failed) throw failed.error;
      if (checks[8].data !== 11) throw Object.assign(new Error('Unexpected schema version'), { code: 'DATABASE_SCHEMA_OUTDATED' });
      res.json({ success: true, status: 'ready', dependencies: { supabase: 'connected', schema: 'current' } });
    } catch (error) {
      const schemaError = ['DATABASE_SCHEMA_OUTDATED', 'PGRST200', 'PGRST202', 'PGRST204', 'PGRST205', '42P01'].includes(error?.code);
      next(Object.assign(new Error(schemaError
        ? 'Database schema is out of date. Apply all backend migrations and retry.'
        : 'Database readiness check failed'), {
        cause: error, status: 503,
        code: schemaError ? 'DATABASE_SCHEMA_OUTDATED' : 'DEPENDENCY_UNAVAILABLE'
      }));
    }
  });

  app.get('/openapi.json', (_req, res) => res.json(openApiSpec));
  app.get('/reference', apiReference({ content: openApiSpec }));

  app.use('/api', globalLimiter);
  loadModules(app, { auth: authLimiter });
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
