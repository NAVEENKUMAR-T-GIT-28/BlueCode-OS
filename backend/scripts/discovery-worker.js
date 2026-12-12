// Separate worker. Never creates jobs. Start only with an enabled Hunter integration.
import 'dotenv/config';
import {setTimeout as wait} from 'node:timers/promises';
import {db} from '../src/infrastructure/database/supabase.js';
import {requireHunterAccess} from '../src/infrastructure/providers/hunter/client.js';
import {createEngine} from '../src/ai/runtime/engine.js';
import {createAccounting} from '../src/ai/runtime/accounting.js';
import {processDiscovery,hunterTransport} from '../src/modules/prospects/services/discovery-worker.js';

requireHunterAccess();
const engine=createEngine({accounting:createAccounting({db})});
const send=hunterTransport({key:process.env.HUNTER_API_KEY.trim()});
// No owner-approved Domain Search INR bound yet. SQL pauses before paid dispatch.
let running=true;
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{running=false;});
while(running){
 try{
   requireHunterAccess();
   if(await processDiscovery({db,engine,send,paginate:process.env.HUNTER_SEARCH_PROFILE==='paid'}))continue;
 }catch{console.warn('Discovery interrupted. Check durable state before reconciliation.');}
 await wait(3000);
}
