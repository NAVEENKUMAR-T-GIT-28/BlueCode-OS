import 'dotenv/config';
import {portConflict} from '../scripts/dev-ports.mjs';
import { loadConfig } from './config/env.js';
import { createApp } from './app.js';
import { printStartupSummary } from './bootstrap/startupLogger.js';



let config;
try { config = loadConfig(); }
catch (error) { console.error(`[startup] ${error.message}`); process.exit(1); }

export const app = createApp(config);
if(config.nodeEnv==='development'&&config.host==='127.0.0.1'&&process.env.BC_LIVE_PROVIDERS===undefined){
  const {installDevelopment}=await import('../scripts/meeting.mjs');
  installDevelopment(app);
}
const server = app.listen(config.port, config.host, () => {
  printStartupSummary(app, config);
  if (!config.supabaseConfigured) console.warn('[startup] Supabase settings are template values; API routes that use the database will return 503 until backend/.env has the real project URL and service_role key.');
});


server.on('error',error=>{
  console.error(error.code==='EADDRINUSE' ? portConflict(config.port) : '[startup] '+error.code);
  process.exit(1);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`[shutdown] ${signal} received`);
  server.close((error) => { if (error) { console.error(error); process.exit(1); } process.exit(0); });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => { console.error('[unhandledRejection]'); shutdown('unhandledRejection'); });
process.on('uncaughtException', (error) => { console.error('[uncaughtException]'); shutdown('uncaughtException'); });
