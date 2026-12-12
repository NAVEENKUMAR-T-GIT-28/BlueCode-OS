import {Router} from 'express';
import {z} from 'zod';
import {db} from '../../../infrastructure/database/supabase.js';
import {ok,parse,wrap,HttpError} from '../../../shared/helpers.js';
import {recordAdminAudit} from '../../../core/middleware/adminAuth.js';
import {directories,directory,detail,metrics,change,period,pageSummary} from '../services/projections.js';

const r=Router();
const get=(path,handler)=>r.get('/'+path,wrap(async(req,res)=>res.json(await handler(req))));
export const summaryRoutes={
 dashboard:'dashboard','dashboard/trends':'trends','dashboard/feature-usage':'features','activity/summary':'activity','activity/features':'features',
 'prospect-activity/summary':'prospects','ai-usage/summary':'usage','email-activity/summary':'email','followups/summary':'followups',
 'reports/summary':'dashboard','reports/usage':'usage','reports/email':'email','reports/providers':'provider',providers:'provider'
};
get('overview',req=>metrics('dashboard',req.query));
get('usage',req=>metrics('usage',req.query));
for(const [path,section] of Object.entries(summaryRoutes))get(path,req=>metrics(section,req.query));
for (const name of ['users','startups','workspaces','subscriptions']) {
 get(name+'/summary', req=>pageSummary(name==='startups'?'workspaces':name, req.query));
}
get('reports/cards', req=>pageSummary('reports',req.query));
const lists=Object.keys(directories).filter(k=>!['deliveries','hunter'].includes(k));
for(const name of lists)get(name,req=>directory(name,req.query));
r.get('/exports/:dataset',wrap(async(req,res)=>{
 const dataset=req.params.dataset;
 if(!lists.includes(dataset)&&dataset!=='hunter')throw new HttpError(404,'Unknown export dataset');
 const result=await directory(dataset,req.query);
 await recordAdminAudit(req,'admin.export.page',dataset,null,{page:result.pagination.page,rows:result.data.length,requestId:req.id});
 res.set('Cache-Control','no-store').json(result);
}));
get('plans/:code',async req=>({data:await detail('plans',req.params.code)}));
get('users/:id',async req=>{
 const user=await detail('users',req.params.id);
 const range=period({});
 return {data:{...user,usage_last_30_utc_days:ok(await db.rpc('admin_user_usage',{actor:user.id,...range}))},period:range};
});
for(const name of ['startups','workspaces','subscriptions','email-campaigns','audit-events']){
 get(name+'/:id',async req=>({data:await detail(name,req.params.id)}));
}
get('providers/hunter/usage',req=>directory('hunter',req.query));
get('providers/:provider/summary',req=>{
 if(req.params.provider!=='hunter')throw new HttpError(404,'Provider metrics unavailable');
 return metrics('provider',req.query);
});
get('dashboard/recent-activity',req=>directory('activity',req.query));
get('reports/startups',req=>directory('startups',req.query));
get('audit-events/:id/changes',async req=>{
 const event=await detail('audit-events',req.params.id);
 const row=ok(await db.from('admin_audit_events').select('details').eq('id',event.id).single());
 const clean=state=>Object.fromEntries(['status','plan_code','ends_at'].filter(k=>state&&Object.hasOwn(state,k)).map(k=>[k,state[k]]));
 return {data:{...event,before:clean(row.details?.before),after:clean(row.details?.after)}};
});
get('system/status',async()=>({data:{schema_version:ok(await db.rpc('bluecode_schema_version')),worker_heartbeat:null}}));
get('prospect-activity/:startupId',req=>metrics('prospects',req.query,parse(z.string().uuid(),req.params.startupId)));
for(const [child,name] of [['users','users'],['usage','ai-usage'],['subscriptions','subscriptions']]){
 get('startups/:id/'+child,req=>directory(name,req.query,{startup_id:parse(z.string().uuid(),req.params.id)}));
}
get('startups/:id/report',async req=>{
 const workspace=await detail('startups',req.params.id);
 const [totals,recent,engagement]=await Promise.all([metrics('workspace',req.query,workspace.id),directory('activity',{pageSize:5,...req.query},{startup_id:workspace.id}),metrics('activity',req.query,workspace.id)]);
 return {...totals,data:{...totals.data,engagement:engagement.data},workspace,recentActivity:recent.data};
});
for(const [child,name] of [['activity','activity'],['usage','ai-usage']])get('users/:id/'+child,req=>directory(name,req.query,{user_id:parse(z.string().uuid(),req.params.id)}));
get('email-campaigns/:id/deliveries',req=>directory('deliveries',req.query,{template_id:parse(z.string().uuid(),req.params.id)}));
r.patch('/startups/:id/status',wrap(async(req,res)=>res.json(await change(req,'startup',parse(z.object({status:z.enum(['active','suspended'])}).strict(),req.body)))));
r.patch('/subscriptions/:id',wrap(async(req,res)=>{
 const input=parse(z.object({status:z.enum(['trialing','active','expired','cancelled']).optional(),planCode:z.string().min(1).max(100).optional(),endsAt:z.string().datetime().nullable().optional()}).strict().refine(v=>Object.keys(v).length>0),req.body);
 const patch={};
 if(input.planCode!==undefined){
  const plan=ok(await db.from('plans').select('code').eq('code',input.planCode).maybeSingle());
  if(!plan)throw new HttpError(400,'Unknown plan code');
  patch.plan_code=plan.code;
 }
 if(input.status!==undefined)patch.status=input.status;
 if(input.endsAt!==undefined)patch.ends_at=input.endsAt;
 res.json(await change(req,'subscription',patch));
}));
export default r;
