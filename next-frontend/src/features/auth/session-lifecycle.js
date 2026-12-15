import {cancellable,samePeriod,historyMatch,cancelled} from "../subscriptions/cancellation.mjs";
import {authorizeSettings,sameSettingsFields} from "../settings/mutation-policy.mjs";
import {payload as followupPayload,eligible as followupEligible} from "../follow-ups/mutation-policy.mjs";
import {revisionPayload,confirmRevision} from "../outreach/revision-policy.mjs";
import {evidencePayload} from '../discovery/evidenceContract.mjs';
import {canChoosePrimary} from '../discovery/discoveryProfiles.mjs';
// Isolated authentication controller. No browser storage or network fallback.
import {createIntegrationClient} from '../../shared/api/integration.js';
import {startupPath,validatedStartupPayload} from '../onboarding/startup-api.js';
import {bookingPayload} from '../onboarding/booking-api.js';
import {saveRequest,approveRequest,criteriaPayload,profileCapacity} from '../icp/icp-api.js';
export function createAuthLifecycle(options) {
  const {api,session}=createIntegrationClient(options);
  const passive=options?.mode===undefined||options.mode==='passive';
  let state=Object.freeze({passive,loading:false,data:undefined,error:null});
  let generation=0, busy=false, disposed=false;
  const listeners=new Set();
  const publish=(next)=>{state=Object.freeze({...state,...next});for(const fn of listeners)fn();};
  const unsubscribe=session.subscribe(()=>{generation++;publish({data:undefined,loading:false,error:null});});
  const ensure=()=>{if(disposed||passive)throw Error('Authentication disabled');};
  async function restore(){
    ensure();
    const id=++generation;
    publish({loading:true,data:undefined,error:null});
    try {
      const result=await api('/auth/me?view=founder');
      if(id!==generation)throw Error('Session changed');
      const u=result?.user,n=result?.navigation;
      if(u?.role!=='owner'||typeof u.id!=='string'||!u.id||typeof u.startupId!=='string'||!u.startupId||typeof n?.onboardingComplete!=='boolean')throw Object.assign(Error('Founder session unavailable'),{status:403});
      const data=Object.freeze({user:Object.freeze({id:u.id,startupId:u.startupId,role:u.role,name:u.name,email:u.email}),navigation:Object.freeze({onboardingComplete:n.onboardingComplete})});
      publish({loading:false,data,error:null});return data;
    }catch(e){if(!disposed&&(id===generation||(state.data===undefined&&!state.loading&&e.status===401)))publish({loading:false,data:undefined,error:Object.freeze({status:e.status??0,message:'Session unavailable'})});throw e;}
  }
  async function read(path,{signal}={}){
    ensure();
    const identity=state.data;
    if(!identity||state.loading||state.error||typeof path!=='string'||/^\/auth(?:\/|\?|$)/.test(path))throw Error('Authenticated read disabled');
    try {
      const result=await api(path,{method:'GET',signal});
      signal?.throwIfAborted();
      if(disposed||state.data!==identity)throw Error('Session changed');
      return result;
    }catch(e){if(e.status===401&&!disposed&&(state.data===identity||(!state.data&&!state.loading))){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
  }
  async function updateStartup(form,identity){
    return exclusive(async()=>{
      if(!identity||state.data!==identity||state.loading||state.error||identity.navigation.onboardingComplete)throw Error('Startup update disabled');
      const payload=validatedStartupPayload(form);
      try {
        const r=await api(startupPath,{method:'PATCH',body:JSON.stringify(payload)});
        if(disposed||state.data!==identity||r?.saved!==true)throw Error('Startup save unconfirmed');
        return true;
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function finishOnboarding(link,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||identity.navigation.onboardingComplete)throw Error('Onboarding session changed');};
      current();
      const payload=bookingPayload(link);
      try {
        const saved=await api(startupPath,{method:'PATCH',body:JSON.stringify(payload)});
        current();
        if(saved?.saved!==true)throw Error('Booking save unconfirmed');
        const result=await api('/onboarding/complete',{method:'POST',body:'{}'});
        current();
        if(typeof result?.completedAt!=='string'||!Number.isFinite(Date.parse(result.completedAt)))throw Error('Onboarding completion unconfirmed');
        const restored=await restore();
        if(restored.user.id!==identity.user.id||restored.user.startupId!==identity.user.startupId){session.clear();throw Error('Session changed');}
        if(!restored.navigation.onboardingComplete)throw Error('Onboarding completion unconfirmed');
        return restored;
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function trialAction(action,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||!identity.navigation.onboardingComplete)throw Error('Trial session unavailable');};
      current();
      if(!['claim','dismiss'].includes(action))throw Error('Unknown trial action');
      const before=await read('/subscriptions/current');
      current();
      if(before?.active!==false||before.trialEligible!==true||before.trialOfferDismissed!==false)throw Error('Trial unavailable');
      let result;
      try{result=await api(action==='claim'?'/subscriptions/claim-trial':'/onboarding/dismiss-trial',{method:'POST',body:'{}'});}catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
      current();
      if(action==='claim'){
        const sub=result?.subscription;
        if(!sub?.id||sub.startup_id!==identity.user.startupId||sub.plan_code!=='trial'||sub.status!=='trialing'||!Number.isFinite(Date.parse(sub.started_at))||!(Date.parse(sub.ends_at)>Date.parse(sub.started_at)))throw Error('Trial activation unconfirmed');
      }else if(result?.success!==true)throw Error('Trial dismissal unconfirmed');
      return true;
    });
  }
  async function icpAction(action,manage,row,criteria,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||identity.navigation.onboardingComplete!==manage)throw Error('ICP session unavailable');};
      current();
      if(!['save','approve'].includes(action)||typeof manage!=='boolean')throw Error('Invalid ICP action');
      const context=await read('/icp?view=founder');current();
      let persisted=context?.icp??null;
      if(manage){const library=await read('/icp/profiles');current();if(!Array.isArray(library?.items))throw Error('ICP library unavailable');persisted=row?library.items.find(i=>i.id===row.id):null;
        if(!row){const sub=await read('/subscriptions/current');const plans=await read('/subscriptions/plans');current();const cap=profileCapacity(sub,plans?.plans??[]);if(cap===null||library.items.length>=cap)throw Error('ICP capacity unavailable');}}
      if(row?(!persisted||persisted.id!==row.id||persisted.updated_at!==row.updated_at||!Number.isFinite(Date.parse(row.updated_at))):persisted)throw Error('ICP revision changed');
      if(action==='approve'&&!row)throw Error('Review a saved ICP first');
      const startup=context?.startup??{};
      const payload=action==='save'?criteriaPayload({...criteria,size:criteria?.company_size,painPoints:criteria?.pain_points,targetCompanyTypes:criteria?.target_company_types},{...startup,problemSolved:startup.problemSolved??startup.problem_solved}):null;
      if(payload&& (typeof payload.exclusions!=='string'||payload.exclusions.length>2000))throw Error('Invalid exclusions');
      const req=action==='save'?saveRequest(manage,row,payload):approveRequest(manage,row);
      current();
      try{const result=await api(req.path,{method:req.method,body:JSON.stringify(req.body)});current();const icp=result?.icp;
        if(!icp||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(icp.id)||icp.startup_id!==identity.user.startupId||!Number.isFinite(Date.parse(icp.updated_at))||(row&&icp.id!==row.id)||icp.is_approved!==(action==='approve'))throw Error('ICP action unconfirmed. Reload before retrying.');
        return icp;
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function discoveryAction(action,row,input,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||identity.navigation.onboardingComplete!==true)throw Error('Discovery session unavailable');};
      const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
      current();if(!uuid(row?.id))throw Error('Invalid prospect');
      let path,method,body;
      if(action==='evidence') {path='/prospects/'+row.id+'/company-evidence';method='PUT';body=evidencePayload(input?.version,input?.form);}
      else if(action==='primary'&&uuid(row.evaluation_id)&&uuid(input?.id)&&canChoosePrimary(row,input)){path='/decision-makers/'+input.id;method='PATCH';body={primary:true,evaluationId:row.evaluation_id};}
      else throw Error('Invalid discovery action');
      try{const result=await api(path,{method,body:JSON.stringify(body)});current();
        if(action==='primary'?result?.primary!==true:(!result?.version||typeof result.version!=='string'||result.evidence?.suppliedBy!==identity.user.id||result.evidence?.status!=='founder_supplied_unverified'||result.evidence?.sourceUrl!==body.input.sourceUrl))throw Error('Discovery action unconfirmed. Reload before retrying.');
        return result;
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function outreachAction(action,record,revision,input,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||!identity.navigation.onboardingComplete)throw Error('Outreach session unavailable');};
      current();const p=revisionPayload(action,revision?.id,input);
      if(!/^[0-9a-f-]{36}$/i.test(record?.id??''))throw Error('Invalid conversation');
      try{const fresh=await api('/outreach/'+record.id);current();const row=fresh?.outreach;
        const latest=row?.outreach_draft_revisions?.filter(r=>r.stage===0).sort((a,b)=>b.revision-a.revision)[0];
        if(row?.id!==record.id||latest?.id!==p.revisionId||row.status!==(action==='revoke'?'approved':'draft'))throw Error('Stale revision. Reload before retrying.');
        const result=await api('/outreach/revisions',{method:'POST',body:JSON.stringify(p)});current();return confirmRevision(result,record.id,p);
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function followupAction(action,row,stage,body,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||identity.navigation.onboardingComplete!==true)throw Error('Follow-up session unavailable');};
      current();const p=followupPayload(action,stage,row?.revision_id,body);
      if(!followupEligible(row,p))throw Error('Follow-up action unavailable');
      try{const path='/follow-ups/'+row.id;const fresh=await api(path);current();
        if(fresh?.followUp?.id!==row.id||fresh.followUp.outreach_id!==row.outreach_id||fresh.followUp.status!==row.status||!Array.isArray(fresh.replies)||fresh.replies.length||!followupEligible(fresh.followUp,p))throw Error('Stale or suppressed sequence. Refresh first.');
        const result=await api(path,{method:'PATCH',body:JSON.stringify(p)});current();if(result?.action!==action)throw Error('Follow-up action unconfirmed. Refresh first.');return result;
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function settingsAction(base,payload,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||identity.navigation.onboardingComplete!==true)throw Error('Settings session unavailable');};
      current();const p=JSON.parse(JSON.stringify(payload));if(!authorizeSettings(p))return {saved:false};
      try{const fresh=await api('/settings');current();if(!sameSettingsFields(base,fresh,p))throw Error('Settings changed. Reload before saving.');
        const result=await api('/settings',{method:'PATCH',body:JSON.stringify(p)});current();if(result?.saved!==true)throw Error('Settings save unconfirmed');return result;
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function cancelSubscription(displayed,identity){
    return exclusive(async()=>{
      const current=()=>{if(disposed||!identity||state.data!==identity||state.loading||state.error||!identity.navigation.onboardingComplete)throw Error('Subscription session unavailable');};
      current();if(!cancellable(displayed))throw Error('Cancellation unavailable');
      const before=await read('/subscriptions/current');current();
      if(!cancellable(before)||!samePeriod(displayed.subscription,before.subscription))throw Error('Subscription changed. Refresh before cancelling.');
      const original=historyMatch(await read('/subscriptions/history?page=1'),before.subscription);current();
      if(!original)throw Error('Subscription identity unavailable');
      try{
        const ack=await api('/subscriptions/cancel',{method:'POST',body:'{}'});current();
        if(!cancelled(original,ack?.subscription))throw Error('Cancellation unconfirmed. Refresh before retrying.');
        const after=await read('/subscriptions/current');current();
        const history=await read('/subscriptions/history?page=1');current();
        const saved=historyMatch(history,after?.subscription);
        if(!saved||saved.id!==original.id||!cancelled(original,saved)||!cancelled(original,after.subscription)||after.active!==(original.plan_code!=='trial'))throw Error('Cancellation unconfirmed. Refresh before retrying.');
        return true;
      }catch(e){if(e.status===401&&!disposed&&state.data===identity){session.clear();publish({error:Object.freeze({status:401,message:'Session unavailable'})});}throw e;}
    });
  }
  async function exclusive(fn){ensure();if(busy)throw Error('Authentication operation pending');busy=true;try{return await fn();}finally{busy=false;}}
  return Object.freeze({mode:options?.mode??'passive',snapshot:()=>state,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},read,cancelSubscription,settingsAction,followupAction,outreachAction,discoveryAction,icpAction,updateStartup,finishOnboarding,trialAction,restore:()=>exclusive(async()=>{if(state.error?.message==='Logout unconfirmed')throw Error('Retry logout first');return restore();}),login:(email,password)=>exclusive(async()=>{session.clear();try{await api('/auth/login',{method:'POST',body:JSON.stringify({email,password})});return await restore();}catch(e){if(!disposed)publish({loading:false,data:undefined,error:Object.freeze({status:e.status??0,message:'Session unavailable'})});throw e;}}),register:payload=>exclusive(async()=>{if(state.data||state.error?.message==='Logout unconfirmed')throw Error('Registration unavailable');session.clear();try{const r=await api('/auth/register',{method:'POST',body:JSON.stringify(payload)});if(disposed||!r?.user?.id||r.user.role!=='owner')throw Error('Registration unconfirmed');const restored=await restore();if(restored.user.id!==r.user.id||restored.user.startupId!==r.user.startupId){session.clear();throw Error('Registration session mismatch');}return restored;}catch(e){if(!disposed)publish({loading:false,data:undefined,error:Object.freeze({status:e.status??0,message:'Registration unavailable'})});throw e;}}),logout:()=>exclusive(async()=>{session.clear();try{const r=await api('/auth/logout',{method:'POST'});if(disposed)throw Error('Session changed');if(r?.loggedOut!==true)throw Error('Logout unconfirmed');publish({loading:false,data:undefined,error:Object.freeze({status:401,message:'Signed out'})});}catch(e){if(!disposed)publish({error:Object.freeze({status:0,message:'Logout unconfirmed'})});throw e;}}),dispose(){disposed=true;generation++;unsubscribe();listeners.clear();state=Object.freeze({passive,loading:false,data:undefined,error:null});}});
}
