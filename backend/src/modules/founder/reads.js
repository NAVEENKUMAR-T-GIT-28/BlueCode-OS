import { z } from 'zod';
import { db } from '../../infrastructure/database/supabase.js';
import { wrap,parse,ok,HttpError } from '../../shared/helpers.js';
import { requireAuth } from '../../core/middleware/auth.js';
import { UUID,prospectToUi } from '../workspace/shared/workspaceMap.js';
import { subscription } from './profile.js';

const paging=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(25),q:z.string().trim().max(200).default('')});
const priorities=z.enum(['Hot','High','Medium','Low','Unscored']);
const filters=paging.extend({priority:z.string().max(100).transform(value=>value.split(',').map(item=>item.trim())).pipe(z.array(priorities).min(1).max(5)).optional(),order:z.enum(['asc','desc']).default('desc')});
const cards='id,company,industry,location,size,score,priority,status';
const scoped=(table,columns,sid,options)=>db.from(table).select(columns,options).eq('startup_id',sid);
const counts=async sid=>ok(await db.rpc('founder_counts',{p_startup:sid}));
function search(query,fields,q){
  if(!q)return query;
  // Quote PostgREST filter values and escape LIKE wildcards.
  const literal=q.replace(/[\\%_]/g,'\\$&').replace(/["\\]/g,'\\$&');
  return query.or(fields.map(field=>field+'.ilike."%'+literal+'%"').join(','));
}
async function page(query,{page,limit}){
  const result=await query.range((page-1)*limit,page*limit-1);
  return {data:ok(result),pagination:{page,limit,total:result.count}};
}
async function resolve(sid,ref){
  parse(z.string().min(1).max(200),ref);
  const lookup=async key=>ok(await scoped('prospects','id',sid).eq(key,ref).not('source','ilike','Illustrative mock record%').maybeSingle());
  const record=(UUID.test(ref)&&await lookup('id'))||await lookup('client_ref');
  if(!record)throw new HttpError(404,'Prospect not found');
  return record.id;
}

export function mountReads(router,projection){
  function get(path,handler,projected=false){
    router.get(path,...(projected?[projection]:[]),requireAuth,wrap(async(req,res)=>res.json(await handler(req.user.startupId,req))));
  }
  get('/dashboard',async sid=>{
    const [summary,priorityProspects,activities,due,subscription]=await Promise.all([counts(sid),
      scoped('founder_prospect_cards','id,company,person,role,score',sid).eq('priority','Hot').order('score',{ascending:false}).order('id').limit(3).then(ok),
      scoped('activities','id,title,detail,created_at',sid).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(4).then(ok),
      scoped('follow_ups','id',sid,{head:true,count:'exact'}).eq('status','pending').lte('due_at',new Date().toISOString()),
      db.from('subscriptions').select('plan_code,status,ends_at').eq('startup_id',sid).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle().then(ok)]);
    ok(due);
    const {total,qualified,withDraft,contactedStage,followUpStage}=summary;
    return {counts:{total,qualified,withDraft,contactedStage,followUpStage,followUpsDue:due.count},subscription,priorityProspects,activities};
  },true);
  for(const [path,leads] of [['/prospects',false],['/leads',true]]){
    get(path,async(sid,req)=>{
      const d=parse(filters,req.query);
      let query=scoped('founder_prospect_cards',cards+(leads?',fit,whyNow,person,role':''),sid,{count:'exact'});
      if(d.priority)query=query.in('priority',d.priority);
      query=search(query,['company','industry','location'],d.q).order('score',{ascending:d.order==='asc',nullsFirst:false}).order('id');
      const [list,summary]=await Promise.all([page(query,d),leads?counts(sid):null]);
      if(!leads)return list;
      const {hot,high,medium,low,unscored}=summary;
      return {...list,summary:{hot,high,medium,low,unscored}};
    },!leads);
  }
  get('/outreach/approval-status',async()=>({
    approvalsAvailable:false,reason:'Founder sample approval and batch scheduling are unavailable.'
  }));
  get('/prospect-reference',async(sid,req)=>({id:await resolve(sid,req.query.ref)}));
  get('/prospects/:id',async(sid,req)=>{
    const id=parse(z.string().uuid(),req.params.id);
    const row=ok(await scoped('prospects',
      'id,company,domain,website,industry,location,company_size,description,source,icp_fit_score,priority,score_source,icp_evaluated,fit_reasons,evaluation,pipeline_status,why_now',sid)
      .eq('id',id).not('source','ilike','Illustrative mock record%').maybeSingle());
    if(!row)throw new HttpError(404,'Prospect not found');
    const [signals, decisionMakers] = await Promise.all([
      scoped('prospect_signals','signal_type,description,evidence,evidence_url,confidence',sid)
        .eq('prospect_id',id).order('id').then(ok),
      scoped('decision_makers','id,name,position,email,is_primary,verification',sid)
        .eq('prospect_id',id).order('is_primary',{ascending:false}).order('id').then(ok)
    ]);
    row.prospect_signals = signals;
    row.decision_makers = decisionMakers;
    return {prospect:{...prospectToUi(row),priority:row.priority??'Unscored'},signals:row.prospect_signals,decisionMakers:row.decision_makers};
  },true);
  get('/decision-makers',async(sid,req)=>{
    const d=parse(paging,req.query);
    const query=scoped('founder_contacts','id,prospectId,company,industry,person,role,email,score,isPrimary,verification',sid,{count:'exact'});
    const [list,summary]=await Promise.all([page(search(query,['company','person','role','email'],d.q).order('company').order('id'),d),
      db.rpc('founder_contact_counts',{p_startup:sid}).then(ok)]);
    return {...list,summary};
  });

  get('/pipeline',async(sid,req)=>{
    const d=parse(paging.extend({filter:z.enum(['all','positive','booking','booked','contacted','followup']).default('all')}),req.query);
    let query=scoped('founder_pipeline_rows','id,company,industry,person,score,status,intent,stage,meetingBooked,bookingLinkSent,followUpDue',sid,{count:'exact'});
    const byFilter={positive:['intent','positive'],booked:['meetingBooked',true],booking:['bookingLinkSent',true],
      contacted:['stage','Contacted'],followup:['followUpDue',true]};
    if(byFilter[d.filter])query=query.eq(...byFilter[d.filter]);
    query=search(query,['company','industry','person'],d.q).order('meetingBooked',{ascending:false})
      .order('bookingLinkSent',{ascending:false}).order('score',{ascending:false,nullsFirst:false}).order('id');
    const [list,summary]=await Promise.all([page(query,d),db.rpc('founder_pipeline_counts',{p_startup:sid}).then(ok)]);
    return {...list,summary};
  });
  get('/next-best-action',async sid=>{
    const [summary,featured,positive,pipeline]=await Promise.all([counts(sid),
      scoped('founder_prospect_cards','id,company,industry,score',sid).gte('score',50).order('score',{ascending:false}).order('id').limit(1).maybeSingle().then(ok),
      scoped('founder_pipeline_rows','id',sid).eq('intent','positive').eq('bookingLinkSent',false).eq('meetingBooked',false).order('id').limit(1).maybeSingle().then(ok),
      db.rpc('founder_pipeline_counts',{p_startup:sid}).then(ok)]);
    return {eligible:summary.qualified+summary.medium,priority:summary.qualified,featured,
      positiveProspectId:positive?.id??null,followUpsDue:pipeline.followUpsNeeded,approvalAvailable:false,pendingApprovals:null};
  });
  const planFields='code,name,priceInr:price_inr,durationDays:duration_days,users:max_users,prospects:max_prospects,qualifiedLeads:max_qualified_leads,decisionMakers:max_dm_searches,initialEmails:max_initial_emails,firstFollowUps:max_first_follow_ups,secondFollowUps:max_second_follow_ups';
  get('/plans',async sid=>{
    const [plans,sub]=await Promise.all([db.from('plans').select(planFields).order('price_inr').order('code').then(ok),subscription(sid)]);
    return {plans,selectedPlan:sub?.plan_code??null};
  });
  get('/reports',async(sid,req)=>{
    const d=parse(z.object({type:z.enum(['pilot','monthly']).default('pilot'),period:z.coerce.number().int().min(1).max(90).default(30)}),req.query);
    const [trial,sub]=await Promise.all([scoped('subscriptions','status,started_at,ends_at',sid).eq('plan_code','trial')
      .order('started_at').order('id').limit(1).maybeSingle().then(ok),subscription(sid)]);
    const day=86400000, now=Date.now(),start=trial?Date.parse(trial.started_at):null;
    const pilotEnd=start===null?null:start+15*day;
    const eligibility={pilotReportReady:!!(trial&&trial.status!=='cancelled'&&pilotEnd<=now&&Date.parse(trial.ends_at)>=pilotEnd-60000),
      monthlyReportReady:false,monthlyReason:'Completed paid months cannot be verified from subscription records.'};
    const from=d.type==='pilot'?start:now-d.period*day;
    const to=d.type==='pilot'?pilotEnd:now;
    const period={from:from===null?null:new Date(from).toISOString(),to:to===null?null:new Date(to).toISOString()};
    const ready=d.type==='pilot'?eligibility.pilotReportReady:eligibility.monthlyReportReady;
    const [summary,quota,usage]=await Promise.all([ready?db.rpc('founder_report',{p_startup:sid,p_from:period.from,p_to:period.to}).then(ok):null,
      db.from('plans').select(planFields).eq('code',d.type==='pilot'?'trial':sub?.plan_code??'').maybeSingle().then(ok),
      ready?db.rpc('allowance_usage',{tenant:sid,since_at:period.from,until_at:period.to}).then(ok):null]);
    return {reportType:d.type,period,eligibility,summary,quota,usage,selectedPlan:sub?.plan_code??null};
  });
}
