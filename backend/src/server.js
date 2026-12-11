import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { createApp } from './app.js';
import { printStartupSummary } from './bootstrap/startupLogger.js';

import { startFollowups } from './modules/followups/worker.js';

let config;
try { config = loadConfig(); }
catch (error) { console.error(`[startup] ${error.message}`); process.exit(1); }

const app = createApp(config);
const server = app.listen(config.port, config.host, () => {
  printStartupSummary(app, config);
  if (!config.supabaseConfigured) console.warn('[startup] Supabase settings are template values; API routes that use the database will return 503 until backend/.env has the real project URL and service_role key.');
});

const stopFollowups = config.supabaseConfigured ? startFollowups() : () => {};
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopFollowups();
  console.log(`[shutdown] ${signal} received`);
  server.close((error) => { if (error) { console.error(error); process.exit(1); } process.exit(0); });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => { console.error('[unhandledRejection]', reason); });
process.on('uncaughtException', (error) => { console.error('[uncaughtException]', error); shutdown('uncaughtException'); });
