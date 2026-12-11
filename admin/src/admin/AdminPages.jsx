import {mapOperatingTrend,mapRecordedFeatures} from '../services/api-mappers.js';
import {useState} from 'react';
import {Activity,Building2,Check,Clock3,CreditCard,Mail,Network,Search,Sparkles,Target,Users,Zap,ArrowLeft} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api} from '../services/api.js';
import {MetricCard,PageHeading,Panel,FeatureChart,TrendChart,DataTable,StatusPill} from './AdminPresentation.jsx';
import {cols,DirectoryPanel,Mutation,Tabs,column} from './DirectoryPanel.jsx';
import {useAdminData} from '../hooks/useAdminData.js';
import {pretty,date,money} from '../utils/format.js';
import {usePeriod} from '../hooks/usePeriod.jsx';
import {Feedback} from '../components/states/Feedback.jsx';
import {UsersPage} from './UserManagement.jsx';
import {StartupReportView} from './StartupReportView.jsx';
import {EmailCampaignsPage} from './EmailCampaignsPage.jsx';
import {DocumentAcceptancePage} from './DocumentAcceptancePage.jsx';

function Workspaces({workspace,search}){
 const [id,setId]=useState(null),state=useAdminData(s=>(workspace?api.workspaces.summary:api.startups.summary)({},s),'directory-summary',!id);
 if(id)return <StartupReportView id={id} workspace={workspace} onBack={()=>setId(null)}/>;
 const data=state.data?.data;
 return <><PageHeading eyebrow="CUSTOMER OPERATIONS" title={workspace?'Workspace management':'Startup management'} description="Review founder workspaces, plan assignments and activity reports."/>
 {data?<div className="admin-metric-grid"><MetricCard icon={Building2} label="Registered startups" value={data.registered_workspaces}/><MetricCard icon={Users} label="Active workspaces" value={data.active_workspaces} tone="teal"/><MetricCard icon={Clock3} label="Suspended workspaces" value={data.suspended_workspaces} tone="amber"/></div>:<Feedback state={state}/>}
 <DirectoryPanel title={workspace?'Workspace directory':'Startup directory'} planFilter statuses={['active','suspended']} search={search} load={workspace?api.workspaces.list:api.startups.list} dataset={workspace?'workspaces':'startups'} columns={cols.workspaces} onOpen={r=>setId(r.id)} actionLabel="View report"/></>;
}
function ActivityPage({search}){
 const {params,control}=usePeriod(),s=useAdminData(signal=>api.activity.summary(params,signal),params);
 const m=s.data?.data;
 return <><PageHeading eyebrow="FOUNDER ACTIVITY" title="User activity tracking" description="Understand recorded workflow activity across founder workspaces." action={control}/>
 {m?<div className="admin-metric-grid"><MetricCard icon={Users} label="Recorded activities" value={m.recorded_activities}/><MetricCard icon={Activity} label="Active days" value={m.active_utc_days} tone="teal"/><MetricCard icon={Target} label="Most-used feature" value={pretty(m.most_used_feature)} tone="green"/></div>:<Feedback state={s}/>}
 <DirectoryPanel title="Founder activity" columns={cols.activity} dataset="activity" load={api.activity.list} params={params} search={search}/></>;
}
function AiUsagePage({search}){
 const {params,control}=usePeriod(),s=useAdminData(signal=>Promise.all([api.usage.summary(params,signal),api.dashboard.trends(params,signal)]),params);
 const m=s.data?.[0].data,days=s.data?.[1].data.days;
 return <><PageHeading eyebrow="AI OPERATIONS" title="AI usage monitoring" description="Review recorded consumption and operating costs by workspace." action={control}/>
 {m?<><div className="admin-metric-grid"><MetricCard icon={Zap} label="AI operations" value={m.recorded_ai_operations}/><MetricCard icon={Sparkles} label="Tokens consumed" value="Unavailable" tone="teal"/><MetricCard icon={CreditCard} label="Recorded workflow cost" value={money(m.recorded_cost_inr)} tone="amber"/></div><Panel title="Operating cost trend" subtitle="Recorded workflow costs in INR" className="admin-chart-panel admin-single-chart">{days.length?<TrendChart metric="cost" formatter={money} data={mapOperatingTrend(days)}/>:<p className="admin-empty-cell">No recorded usage.</p>}</Panel></>:<Feedback state={s}/>}
 <DirectoryPanel title="Customer-wise consumption" columns={cols.usage} dataset="ai-usage" load={api.usage.list} params={params} search={search}/></>;
}
function ProspectsPage({search}){
 const {params,control}=usePeriod(),s=useAdminData(signal=>api.prospects.summary(params,signal),params),m=s.data?.data;
 return <><PageHeading eyebrow="SALES WORKFLOWS" title="Prospect management" description="Monitor research volume and qualified prospect inventory." action={control}/>
 {m?<div className="admin-metric-grid"><MetricCard icon={Search} label="Prospects researched" value={m.allowance_usage.prospects} detail="Charged items by cycle start"/><MetricCard icon={Check} label="Prospects qualified" value={m.qualified} detail="Current inventory" tone="green"/><MetricCard icon={Users} label="Decision-makers found" value={m.current_contacts} detail="Current inventory" tone="teal"/></div>:<Feedback state={s}/>}
 <DirectoryPanel title="Prospect activity" columns={cols.prospects} dataset="prospect-activity" load={api.prospects.list} search={search} params={params}/></>;
}
function SubscriptionDetail({id,onBack}){
 const s=useAdminData(signal=>Promise.all([api.subscriptions.detail(id,{},signal),api.subscriptions.catalog(signal)]),id);
 const [status,setStatus]=useState(''),[plan,setPlan]=useState(''),[ends,setEnds]=useState('');
 if(!s.data)return <Feedback state={s}/>;
 const sub=s.data[0].data,plans=s.data[1].data;
 return <><Button variant="outline" onClick={onBack}><ArrowLeft/>Back to subscriptions</Button><Panel title="Subscription details" subtitle={sub.startup_id}><div className="admin-profile-kv"><div><span>Current plan</span><strong>{pretty(sub.plan_code)}</strong></div><div><span>Assignment status</span><StatusPill>{pretty(sub.status)}</StatusPill></div><div><span>Ends</span><strong>{date(sub.ends_at)}</strong></div></div>
 <div className="admin-table-tools"><label>Plan <select value={plan} onChange={e=>setPlan(e.target.value)}><option value="">Keep current plan</option>{plans.map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select></label><label>Status <select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Keep current status</option>{['trialing','active','expired','cancelled'].map(v=><option key={v}>{v}</option>)}</select></label><label>End date UTC <input type="date" value={ends} onChange={e=>setEnds(e.target.value)}/></label>
 <Mutation label="Update assignment" disabled={!plan&&!status&&!ends} run={()=>api.updateSubscription(id,{...(plan&&{planCode:plan}),...(status&&{status}),...(ends&&{endsAt:new Date(ends+'T00:00:00Z').toISOString()})})} after={()=>{setPlan('');setStatus('');setEnds('');s.retry();}}/></div></Panel></>;
}
function SubscriptionsPage({path,search}){
 const [tab,setTab]=useState(path==='/plans'?'plans':'subscriptions'),[id,setId]=useState(null);
 const state=useAdminData(signal=>api.subscriptions.summary({},signal),'assignments',!id),counts=state.data?.data.subscription_status_counts;
 if(id)return <SubscriptionDetail id={id} onBack={()=>setId(null)}/>;
 return <><PageHeading eyebrow="CUSTOMER BILLING" title="Subscription management" description="Review plan allowances and recorded workspace assignments."/>
 {counts?<div className="admin-metric-grid"><MetricCard icon={CreditCard} label="Active subscriptions" value={counts.active??0}/><MetricCard icon={Clock3} label="Trials in progress" value={counts.trialing??0} tone="green"/><MetricCard icon={Activity} label="Collected revenue" value="Unavailable" tone="teal"/></div>:<Feedback state={state}/>}
 <Tabs items={[[ 'subscriptions','Subscriptions'],['plans','Plan catalog']]} value={tab} onChange={setTab}/><DirectoryPanel key={tab} title={tab==='plans'?'Plan catalog':'Workspace subscriptions'} load={tab==='plans'?api.subscriptions.plans:api.subscriptions.list} dataset={tab} columns={cols[tab]} search={search} statuses={tab==='plans'?null:['active','trialing','expired','cancelled']} onOpen={tab==='plans'?null:r=>setId(r.id)}/></>;
}
function ProvidersPage({search}){
 const {params,control}=usePeriod(),s=useAdminData(signal=>api.providers.summary(params,signal),params),m=s.data?.data;
 return <><PageHeading eyebrow="PLATFORM OPERATIONS" title="API management" description="Review provider requests and reported resource consumption." action={control}/>
 {m?<div className="admin-metric-grid"><MetricCard icon={Network} label="Hunter requests" value={m.hunter_requests}/><MetricCard icon={Zap} label="Hunter credits" value={m.reported_hunter_credits??'Unavailable'} tone="teal"/><MetricCard icon={Activity} label="Recorded HTTP errors" value={m.recorded_http_errors} tone="amber"/></div>:<Feedback state={s}/>}
 <DirectoryPanel title="Provider usage" columns={cols.hunter} load={api.providers.hunter} dataset="hunter" params={params} search={search}/></>;
}
function AnalyticsPage({search}){
 const {params,control}=usePeriod(),s=useAdminData(signal=>Promise.all([api.reports.cards(params,signal),api.dashboard.trends(params,signal),api.dashboard.features(params,signal)]),params);
 const [total,trend,features]=s.data||[];
 return <><PageHeading eyebrow="PLATFORM INTELLIGENCE" title="Reports & analytics" description="Compare recorded usage and engagement across workspaces." action={control}/>
 {total?<><div className="admin-metric-grid"><MetricCard icon={Building2} label="Registered startups" value={total.data.registered_workspaces}/><MetricCard icon={Mail} label="Initial submissions" value={total.data.initial_submissions} tone="teal"/><MetricCard icon={Zap} label="Recorded costs" value={money(total.data.recorded_cost_inr)} tone="amber"/></div><div className="admin-content-grid overview-grid"><Panel title="Usage trend" className="admin-chart-panel"><TrendChart metric="units" data={mapOperatingTrend(trend.data.days)}/></Panel><Panel title="Feature activity"><FeatureChart data={mapRecordedFeatures(features.data.features)}/></Panel></div></>:<Feedback state={s}/>}
 <DirectoryPanel title="Startup report directory" load={api.reports.startups} columns={cols.workspaces} dataset="startups" search={search}/></>;
}
function SupportPage({path,search,user}){
 const [tab,setTab]=useState(path==='/sessions'?'sessions':path==='/system'?'system':'audit');
 const state=useAdminData(signal=>(tab==='system'?api.audit.system:api.auth.sessions)({},signal),tab,['system','sessions'].includes(tab));
 const [event,setEvent]=useState(null),changes=useAdminData(signal=>api.audit.changes(event,{},signal),event,!!event);
 const switches=<Tabs items={[[ 'audit','Admin audit'],['founder','Founder audit'],['system','System status'],['sessions','My sessions']]} value={tab} onChange={v=>{setEvent(null);setTab(v);}}/>;
 return <><PageHeading eyebrow="OPERATIONS & GOVERNANCE" title="Support & audit logs" description="Inspect privileged actions, system readiness and administrator sessions."/>{switches}
 {tab==='audit'&&<>{event?<Panel title="Audit record" action={<Button onClick={()=>setEvent(null)}>Back to audit log</Button>}>{changes.data?<div className="admin-profile-kv">{['status','plan_code','ends_at'].filter(k=>k in changes.data.data.after).map(k=><div key={k}><span>{pretty(k)}</span><strong>{changes.data.data.before[k]??'—'} → {changes.data.data.after[k]??'—'}</strong></div>)}<div><span>Action</span><strong>{changes.data.data.action}</strong></div></div>:<Feedback state={changes}/>}</Panel>:<DirectoryPanel title="Administrative audit trail" dataset="audit-events" columns={cols.audit} load={api.audit.list} search={search} onOpen={r=>setEvent(r.id)}/>}</>}
 {tab==='founder'&&<DirectoryPanel title="Founder security events" dataset="founder-audit" columns={cols.founderAudit} load={api.audit.founder} search={search}/>}
 {tab==='system'&&<Panel title="System readiness">{state.data?<div className="admin-profile-kv"><div><span>Database schema version</span><strong>{state.data.data.schema_version}</strong></div><div><span>Worker heartbeat</span><strong>Unavailable</strong></div></div>:<Feedback state={state}/>}</Panel>}
 {tab==='sessions'&&<Panel title="My administrator sessions">{state.data?<DataTable rows={state.data.data} columns={[column('created_at','Created',date),column('expires_at','Expires',date),{key:'action',label:'Session',render:r=>r.revoked_at?'Revoked':<Mutation label="Revoke session" run={()=>api.revoke(r.id)} after={()=>r.id===user.sessionId?window.dispatchEvent(new Event('admin-session-ended')):state.retry()}/>}]} pageSize={100}/>:<Feedback state={state}/>}</Panel>}</>;
}
export function AdminPages(props){
 switch(props.path){
 case '/users':return <UsersPage {...props}/>;
 case '/startups':case '/workspace':return <Workspaces {...props} workspace={props.path==='/workspace'}/>;
 case '/document-acceptance':case '/document-acceptance/report':case '/clickthrough':return <DocumentAcceptancePage/>;
 case '/activity':return <ActivityPage {...props}/>;
 case '/ai-usage':return <AiUsagePage {...props}/>;
 case '/prospects':return <ProspectsPage {...props}/>;
 case '/email':case '/campaigns':case '/followups':return <EmailCampaignsPage {...props}/>;
 case '/plans':case '/subscriptions':return <SubscriptionsPage {...props}/>;
 case '/apis':return <ProvidersPage {...props}/>;
 case '/analytics':return <AnalyticsPage {...props}/>;
 case '/support':case '/audit':case '/system':case '/sessions':return <SupportPage {...props}/>;
 default:return <Panel title="Page unavailable"><Button onClick={()=>props.onNavigate('/')}>Dashboard</Button></Panel>;
 }
}
