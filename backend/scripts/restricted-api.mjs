// Started only by the disposable integration harness, never by the normal launcher.
import {randomBytes} from 'node:crypto';
import {gate,origin,databaseFetch} from './restricted-api-policy.mjs';
const key=process.env.BC_RESTRICTED_REST_SECRET;
if(process.env.BC_RESTRICTED_CHILD!=='1'||!key||!/^[a-f0-9]{64}$/.test(key))throw Error('Use the disposable integration harness');
// Discard all inherited application/provider settings before importing application modules.
for(const name of Object.keys(process.env))if(!['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','HOME','USERPROFILE'].includes(name))delete process.env[name];
const {default:jwt}=await import('jsonwebtoken');
const secret=()=>randomBytes(32).toString('hex');
Object.assign(process.env,{NODE_ENV:'development',HOST:'127.0.0.1',PORT:'4000',CORS_ORIGINS:origin,JWT_SECRET:secret(),ADMIN_JWT_SECRET:secret(),SUPABASE_URL:'http://127.0.0.1:54042',SUPABASE_SERVICE_ROLE_KEY:jwt.sign({role:'service_role'},key,{algorithm:'HS256'}),AI_PROVIDER:'disabled',AI_OBSERVABILITY:'disabled',FOLLOWUP_ENABLED:'false',AUTH_RATE_LIMIT:'120'});
globalThis.fetch=databaseFetch(globalThis.fetch);
const {default:express}=await import('express');
const {createApp}=await import('../src/app.js');
const {loadConfig}=await import('../src/config/env.js');
const {checkReadiness}=await import('../src/core/readiness.js');
const {db}=await import('../src/infrastructure/database/supabase.js');
await checkReadiness(db);
const outer=express();outer.disable('x-powered-by');outer.use(gate);outer.use(createApp(loadConfig()));
const server=outer.listen(4000,'127.0.0.1',()=>console.log('Restricted API ready'));
server.on('error',()=>{process.exitCode=1;});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
