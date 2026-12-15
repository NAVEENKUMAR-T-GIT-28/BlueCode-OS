// Only process persisted Founder authorizations and scheduled thread checks.
import 'dotenv/config';
import {setTimeout as wait} from 'node:timers/promises';
import {db} from '../src/infrastructure/database/supabase.js';
import {checkReadiness} from '../src/core/readiness.js';
import {ok} from '../src/shared/helpers.js';
import {processClaim} from '../src/modules/followups/worker.js';
import {config} from '../src/modules/followups/config.js';
import {deliverQueued} from '../src/modules/outreach/services/submission.js';

await checkReadiness(db);
if(process.env.NODE_ENV==='production'&&!['FOLLOWUP_1_DELAY_SECONDS','FOLLOWUP_FINAL_CHECK_DELAY_SECONDS','EMAIL_INTERVAL_SECONDS'].every(k=>process.env[k]))
 throw Error('Configure approved production email timing first.');
const seconds=Number(process.env.EMAIL_INTERVAL_SECONDS??60);
if(!Number.isSafeInteger(seconds)||seconds<1)throw Error('Invalid delivery interval');
let running=true,offset=0;
const shutdown=new AbortController();
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
 running=false;
 shutdown.abort();
});
while(running){
 try{
  const rows=ok(await db.from('outreach').select('id,startup_id').eq('status','queued').order('created_at').order('id').range(offset,offset));
  if(!running)break;
  if(!rows.length)offset=0;
  else{
   offset++;
   const row=rows[0];
   const draft=ok(await db.from('outreach_draft_revisions').select('id,approved_by')
    .eq('startup_id',row.startup_id).eq('outreach_id',row.id).eq('stage',0).order('revision',{ascending:false}).limit(1).single());
   if(!running)break;
   await deliverQueued({startupId:row.startup_id,id:draft.approved_by},draft.id);
   offset=0;
  }
 }catch{console.warn('Queued email held. Review current status before retrying.');}
 try{
  if(running&&config.enabled){
   const [job]=ok(await db.rpc('claim_due_followup'));
   // A claim returned during shutdown is recovered by normal lease expiry.
   if(running&&job)await processClaim(job);
  }
 }catch{console.warn('Follow-up check interrupted.');}
 if(running)await wait(seconds*1000,undefined,{signal:shutdown.signal}).catch(error=>{
  if(error.name!=='AbortError')throw error;
 });
}
