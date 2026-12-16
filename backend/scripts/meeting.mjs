import {domainPricing} from './founder-providers.mjs';
import {hunterConfigured,hunterLocked} from '../src/infrastructure/providers/hunter/client.js';
import {loadIndustries} from '../src/infrastructure/providers/hunter/industries.js';
import {HttpError} from '../src/core/errors/HttpError.js';

export function installDevelopment(app){
 const status={development:true,hunter:hunterConfigured()&&!hunterLocked()?'ready':'locked'};
 const policy=domainPricing(process.env,status);
 if(policy)status.domainSearch='ready';
 app.locals.founderProviders={status};
 let pending,catalog;
 const mapping=()=>catalog??=loadIndustries().catch(()=>{
   catalog=undefined;throw new HttpError(503,'Hunter catalog unavailable.');
 });
 // The DB lease and immutable job snapshot remain authoritative across restarts.
 function wake(){
   pending??=import('./discovery-worker.js').then(({runDiscoveryWorker})=>{
     const control={allowPagination:true,loadMapping:mapping,ready:()=>true,
       permits:job=>Boolean(job.startup_id && job.founder_id && job.request_key && job.revision &&
        job.criteria_snapshot?.icp?.id===job.icp_id &&
        job.criteria_snapshot.icp.startup_id===job.startup_id &&
        job.criteria_snapshot.icp.approved_at===job.revision)};
     runDiscoveryWorker(control).catch(()=>{pending=undefined;status.hunter='locked';});
   }).catch(error=>{pending=undefined;throw error;});
   return pending;
 }
 app.locals.developmentProviders={
  domainSearch(domain,limit){
   if(!policy||hunterLocked()||!hunterConfigured())throw new HttpError(423,'Check Hunter permissions and approved pricing.');
   // SQL validates the prospect domain and issues a single durable dispatch ticket per evaluation.
   let armed=false;
   return {domain,limit,key:process.env.HUNTER_API_KEY.trim(),policy,arm(){
    if(armed)throw Error('Duplicate lookup');armed=true;
   }};
  },
  wake,
  async discovery(){
   if(status.hunter==='locked')throw new HttpError(423,'Hunter is locked.');
   return {mapIndustries:await mapping(),async submit(user,request,submit){
     const result=await submit();
     await wake();
     return result;
   }};
  }
 };
}

// Compatibility for existing isolated tests and legacy tooling.
export function installMeeting(app){
 installDevelopment(app);
 app.locals.meeting=app.locals.developmentProviders;
 app.locals.founderProviders.status.meeting=true;
}
