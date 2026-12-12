import { z } from 'zod';
import { db } from '../../../infrastructure/database/supabase.js';
import { parse, ok, HttpError } from '../../../shared/helpers.js';

const uuid=z.string().uuid();
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{
  const d=new Date(v+'T00:00:00Z'); return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
});
const dates={range:z.enum(['7d','30d','90d']).optional(),dateFrom:day.optional(),dateTo:day.optional()};
const pageSchema=z.object({page:z.coerce.number().int().min(1).max(1000000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(25),
 search:z.string().trim().max(120).optional(),sort:z.string().optional(),order:z.enum(['asc','desc']).default('desc'),status:z.string().max(40).optional(),startupId:uuid.optional(),planCode:z.string().max(100).optional(),...dates}).strict();
export function period(input) {
 const {dateFrom,dateTo,range}=input;
 if(Boolean(dateFrom)!==Boolean(dateTo)||(range&&dateFrom)) throw new HttpError(400,'Choose a range or both UTC dates');
 const end=dateTo?Date.parse(dateTo)+86400000:Date.parse(new Date().toISOString().slice(0,10))+86400000;
 const start=dateFrom?Date.parse(dateFrom):end-parseInt(range||'30d',10)*86400000;
 if(end<=start||end-start>366*86400000) throw new HttpError(400,'Date range must cover 1 to 366 days');
 return {since_at:new Date(start).toISOString(),until_at:new Date(end).toISOString()};
}
const workspace={table:'admin_workspace_directory',fields:'id,company_name,product,geography,status,created_at,founder_id,founder_name,founder_email,plan_code,subscription_status',search:'company_name',time:'created_at',tenant:'id',statuses:['active','suspended']};
export const directories={
 startups:workspace,workspaces:workspace,
 users:{table:'admin_user_directory',fields:'id,name,email,role,created_at,last_login_at,startup_id,company_name,status,plan_code,subscription_status',search:'name',time:'created_at',statuses:workspace.statuses},
 plans:{table:'plans',key:'code',fields:'code,name,price_inr,max_users,max_icps,max_prospects,max_qualified_leads,max_dm_searches,max_initial_emails,max_first_follow_ups,max_second_follow_ups,max_emails,api_cost_cap_inr,duration_days,monthly_template_approvals',search:'name'},
 subscriptions:{table:'subscriptions',fields:'id,startup_id,plan_code,status,started_at,ends_at,created_at',time:'created_at',search:'plan_code',statuses:['trialing','active','expired','cancelled']},
 activity:{table:'activities',fields:'id,startup_id,user_id,kind,created_at',time:'created_at',search:'kind'},
 'prospect-activity':{table:'prospects',fields:'id,startup_id,company,icp_fit_score,priority,pipeline_status,created_at',time:'created_at',search:'company'},
 'ai-usage':{table:'usage_accounting',fields:'id,startup_id,user_id,kind,outcome,units,cost_inr,created_at',time:'created_at',search:'kind'},
 'email-activity':{table:'mail_messages',fields:'id,startup_id,outreach_id,submission,created_at',time:'created_at',search:'submission'},
 'email-campaigns':{table:'campaign_templates',fields:'id,startup_id,founder_id,cycle,approved_at',time:'approved_at'},
 deliveries:{table:'campaign_deliveries',fields:'id,startup_id,template_id,prospect_id,status,created_at',time:'created_at',search:'status'},
 followups:{table:'followup_sequences',fields:'id,startup_id,outreach_id,status,stage,original_sent_at,next_at',time:'original_sent_at',search:'status'},
 hunter:{table:'hunter_requests',fields:'id,startup_id,operation,requested_at,http_status,reported_credits',time:'requested_at',search:'operation'},
 'founder-audit':{table:'audit_events',fields:'id,startup_id,user_id,action,created_at',time:'created_at',search:'action'},
 'document-acceptance-logs':{table:'legal_acceptances',fields:'id,startup_id,user_id,document_id,document_title,document_version,accepted_at',time:'accepted_at',search:'document_title'},
 'audit-events':{table:'admin_audit_events',fields:'id,admin_user_id,action,resource_type,resource_id,created_at,actor:admin_users(name)',time:'created_at',search:'action'},
};
export async function directory(name,query,scope={}) {
 const def=directories[name], args=parse(pageSchema,query);
 const fields=def.fields.split(','), key=def.key||'id', sort=args.sort||def.time||key;
 if(!fields.includes(sort)||sort.includes(':')) throw new HttpError(400,'Unsupported sort field');
 let q=db.from(def.table).select(def.fields,{count:'exact'});
 for(const [field,value] of Object.entries(scope)) q=q.eq(field,value);
 if(args.startupId){
  const col=def.tenant||'startup_id'; if(!fields.includes(col)) throw new HttpError(400,'Workspace filter unavailable');
  q=q.eq(col,args.startupId);
 }
 if(args.planCode){if(!fields.includes('plan_code')) throw new HttpError(400,'Plan filter unavailable');q=q.eq('plan_code',args.planCode);}
 if(args.status){if(!def.statuses?.includes(args.status)) throw new HttpError(400,'Invalid status');q=q.eq('status',args.status);}
 if(args.search){if(!def.search) throw new HttpError(400,'Search unavailable');q=q.ilike(def.search,'%'+args.search.replace(/[\\%_]/g,'\\$&')+'%');}
 if(args.range||args.dateFrom||args.dateTo){if(!def.time) throw new HttpError(400,'Date filter unavailable');const range=period(args);q=q.gte(def.time,range.since_at).lt(def.time,range.until_at);}
 q=q.order(sort,{ascending:args.order==='asc',nullsFirst:false});
 if(sort!==key)q=q.order(key,{ascending:true});
 const start=(args.page-1)*args.pageSize;
 const result=await q.range(start,start+args.pageSize-1);
 return {data:ok(result),pagination:{page:args.page,pageSize:args.pageSize,total:result.count}};
}
export async function detail(name,id){
 const def=directories[name],key=def.key||'id';
 if(name==='audit-events')parse(z.string().regex(/^[0-9]{1,19}$/),id);
 else if(key==='id')parse(uuid,id);
 else parse(z.string().min(1).max(100),id);
 const row=ok(await db.from(def.table).select(def.fields).eq(key,id).maybeSingle());
 if(!row) throw new HttpError(404,'Record not found');return row;
}
export async function metrics(section,query,tenant){
 const filters=parse(z.object({...dates,startupId:uuid.optional()}).strict(),query);
 const range=period(filters);
 return {data:ok(await db.rpc('admin_metrics',{section,...range,tenant:tenant||filters.startupId||null})),period:range};
}
function countRows(table, status) {
 let query = db.from(table).select('id', {head:true, count:'exact'});
 if (status) query = query.eq('status',status);
 return exactCount(query);
}
async function exactCount(query) {
 const result = await query;
 ok(result);
 if (!Number.isInteger(result.count)) throw new HttpError(502,'Missing exact database count');
 return result.count;
}
export async function pageSummary(section, query) {
 if (section === 'reports') {
  const range = period(parse(z.object(dates).strict(),query));
  const [registered_workspaces,initial_submissions,usage] = await Promise.all([
   countRows('startups'),
   exactCount(db.from('mail_messages').select('id',{head:true,count:'exact'})
    .eq('submission','SUBMITTED').like('request_key','outreach:%')
    .gte('created_at',range.since_at).lt('created_at',range.until_at)),
   db.rpc('admin_metrics',{section:'usage',...range,tenant:null})
  ]);
  return {data:{registered_workspaces,initial_submissions,recorded_cost_inr:ok(usage).recorded_cost_inr},period:range};
 }
 parse(z.object({}).strict(), query);
 if (section === 'subscriptions') {
  const entries = await Promise.all(directories.subscriptions.statuses.map(async status=>
   [status,await countRows('subscriptions',status)]));
  return {data:{subscription_status_counts:Object.fromEntries(entries.filter(([,count])=>count>0))}};
 }
 const users = section === 'users';
 const [total,active_workspaces,suspended_workspaces,trials] = await Promise.all([
  countRows(users?'users':'startups'),countRows('startups','active'),countRows('startups','suspended'),
  users ? countRows('subscriptions','trialing') : undefined
 ]);
 return {data:{[users?'registered_founders':'registered_workspaces']:total,active_workspaces,suspended_workspaces,
  ...(users && {recorded_trials:trials})}};
}
export async function change(req,resource,patch){
 const result=await db.rpc('admin_update_resource',{operator_id:req.admin.id,session_id:req.admin.sessionId,resource,target:parse(uuid,req.params.id),patch,correlation:req.id});
 if(result.error?.code==='42501')throw new HttpError(401,'Administrator session has ended');
 const data=ok(result);if(!data)throw new HttpError(404,'Record not found');return {data};
}
