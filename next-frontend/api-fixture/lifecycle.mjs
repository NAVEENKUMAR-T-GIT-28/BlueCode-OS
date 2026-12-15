import {randomUUID} from 'node:crypto';
import {criteriaPayload} from '../src/features/icp/icp-api.js';
import {validatedStartupPayload} from '../src/features/onboarding/startup-api.js';
import {bookingPayload} from '../src/features/onboarding/booking-api.js';
export function fixtureLifecycle(user,settings,navigation,populated){
 let subscription=null,dismissed=false,revision=0;const items=[];
 const active=()=>subscription?.status==='trialing'&&Date.parse(subscription.ends_at)>Date.now();
 const current=()=>({active:!!active(),subscription,trialEligible:!subscription,trialOfferDismissed:dismissed});
 const stamp=()=>new Date(revision=Math.max(Date.now(),revision+1)).toISOString();
 if(populated){
  const time=stamp();
  items.push({id:randomUUID(),startup_id:user.startupId,name:'Synthetic target',roles:['CEO'],industries:['Technology'],company_size:'11-50',target_company_types:'privately held',geography:'India',pain_points:'Manual tasks',is_approved:true,approved_at:time,updated_at:time});
 }
 function handle(method,path,body){
 const u=new URL(path,'http://127.0.0.1:4199'),p=u.pathname;
 if(method==='GET'){
 if(path==='/api/startup?view=founder')return [200,{account:settings.account,startup:settings.startup,setupComplete:settings.startup.setupComplete??navigation.onboardingComplete,bookingUrl:settings.bookingUrl,documents:[]}];
 if(p==='/api/subscriptions/current')return [200,current()];
 if(p==='/api/subscriptions/history')return [200,{items:subscription?[subscription]:[],page:1,hasMore:false}];
 if(p==='/api/subscriptions/plans')return [200,{plans:[{code:'trial',name:'Synthetic trial',max_icps:3}]}];
 if(p==='/api/icp/profiles')return [200,{items,discovery:{}}];
 if(p==='/api/icp'&&u.searchParams.get('view')==='founder')return [200,{icp:items[0]??null,startup:settings.startup}];
 return;
 }
 if(!navigation.onboardingComplete&&method==='PATCH'&&path==='/api/startup?view=founder'){
  if(body.startup?.setupComplete===true&&body.account){
   try{
    const {name:founderName,...account}=body.account;
    const validated=validatedStartupPayload({...body.startup,...account,founderName});
    if(JSON.stringify(body)!==JSON.stringify(validated))return [400,{error:'Invalid startup fields'}];
    Object.assign(settings.account,validated.account);
    Object.assign(settings.startup,validated.startup);
    return [200,{saved:true}];
   }catch{return [400,{error:'Invalid startup'}];}
  }
  if(Object.keys(body).length!==1||Object.keys(body.startup??{}).length!==1||!items[0]?.is_approved)return [409,{error:'Approved profile required'}];
  try{settings.bookingUrl=settings.startup.bookingUrl=bookingPayload(body.startup.bookingUrl).startup.bookingUrl;return [200,{saved:true}];}
  catch{return [400,{error:'Invalid booking URL'}];}
 }
 if(u.search)return;
 const empty=body&&Object.keys(body).length===0;
 if(!navigation.onboardingComplete){
  if(method==='POST'&&p==='/api/onboarding/complete'&&empty&&items[0]?.is_approved&&settings.bookingUrl){
   navigation.onboardingComplete=true;
   return [200,{completedAt:stamp()}];
  }
  if(method==='PUT'&&p==='/api/icp'){
   try{
    const fields=criteriaPayload({...body,size:body.company_size,painPoints:body.pain_points,targetCompanyTypes:body.target_company_types},settings.startup);
    if(Object.keys(body).some(k=>!Object.hasOwn(fields,k)))throw Error();
    items[0]={...fields,id:items[0]?.id??randomUUID(),startup_id:user.startupId,updated_at:stamp(),is_approved:false};
    return [200,{icp:items[0]}];
   }catch{return [400,{error:'Invalid criteria'}];}
  }
  if(method==='POST'&&p==='/api/icp/approve'&&items[0]&&!items[0].is_approved&&Object.keys(body).length===1&&items[0].updated_at===body.updated_at){
   const time=stamp();items[0]={...items[0],is_approved:true,updated_at:time,approved_at:time};
   return [200,{icp:items[0]}];
  }
  return [409,{error:'Review onboarding state'}];
 }
 if(method==='POST'&&['/api/subscriptions/claim-trial','/api/onboarding/dismiss-trial','/api/subscriptions/cancel'].includes(p)){
 if(!empty)return [400,{error:'Empty body required'}];
 if(p.endsWith('/cancel')){if(!active())return [409,{error:'No active trial'}];subscription={...subscription,status:'cancelled',ends_at:stamp(),cancelled_at:new Date(revision).toISOString()};return [200,{subscription}];}
 if(subscription||dismissed)return [409,{error:'Trial unavailable'}];
 if(p.endsWith('/dismiss-trial')){dismissed=true;return [200,{success:true}];}
 subscription={id:randomUUID(),startup_id:user.startupId,plan_code:'trial',status:'trialing',started_at:stamp(),ends_at:new Date(revision+15*86400000).toISOString(),cancel_at_period_end:false,cancelled_at:null};return [200,{subscription}];
 }
 const match=p.match(/^\/api\/icp\/profiles\/([0-9a-f-]{36})(\/approve)?$/);
 const create=method==='POST'&&p==='/api/icp/profiles';
 if(!create&&!(match&&(match[2]?method==='POST':method==='PUT')))return;
 if(!active())return [409,{error:'Active trial required'}];
 const index=create?-1:items.findIndex(x=>x.id===match[1]);
 if(create&&items.length>=3)return [409,{error:'Capacity reached'}];
 if(!create&&(index<0||items[index].updated_at!==body?.updated_at))return [409,{error:'ICP revision changed'}];
 if(match?.[2]){if(Object.keys(body).length!==1)return [400,{error:'Invalid approval'}];const time=stamp();items[index]={...items[index],is_approved:true,approved_at:time,updated_at:time};return [200,{icp:items[index]}];}
 try{const raw=create?body:body.criteria;const criteria=criteriaPayload({...raw,size:raw.company_size,painPoints:raw.pain_points,targetCompanyTypes:raw.target_company_types},settings.startup);
 if(Object.keys(raw).some(k=>!Object.hasOwn(criteria,k))||typeof criteria.exclusions!=='string'||criteria.exclusions.length>2000)return [400,{error:'Invalid criteria'}];
 const icp={...criteria,id:create?randomUUID():items[index].id,startup_id:user.startupId,updated_at:stamp(),is_approved:false};if(create)items.push(icp);else items[index]=icp;return [200,{icp}];}catch{return [400,{error:'Invalid criteria'}];}
 }
 handle.initialProfile=items[0];
 return handle;
}
