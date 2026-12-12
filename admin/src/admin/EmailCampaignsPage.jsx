import {useState} from 'react';
import {ArrowLeft,Mail,Check,Activity} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api} from '../services/api.js';
import {MetricCard,PageHeading,Panel,StatusPill} from './AdminPresentation.jsx';
import {cols,Tabs,DirectoryPanel} from './DirectoryPanel.jsx';
import {usePeriod} from '../hooks/usePeriod.jsx';
import {Feedback} from '../components/states/Feedback.jsx';
import {useAdminData} from '../hooks/useAdminData.js';
import {date} from '../utils/format.js';
export function EmailCampaignsPage({path,search}){
 const [tab,setTab]=useState(path==='/followups'?'followups':path==='/campaigns'?'campaigns':'email'),[id,setId]=useState(null);
 const {params,control}=usePeriod();
 const summary=useAdminData(s=>tab==='followups'?api.email.followupSummary(params,s):api.email.summary(params,s),[tab,params],!id);
 const campaign=useAdminData(s=>Promise.all([api.email.campaign(id,{},s),api.email.deliveries(id,{pageSize:1},s)]),id,!!id);
 if(id){
 const c=campaign.data?.[0].data;
 return <><div className="admin-profile-topbar"><Button variant="outline" size="sm" onClick={()=>setId(null)}><ArrowLeft/>Back to campaigns</Button></div>{!c?<Feedback state={campaign}/>:<><section className="admin-panel"><div className="admin-panel-heading"><div className="admin-company-cell"><span className="admin-company-mark"><Mail/></span><span><h2>Campaign details</h2><p>Campaign <code>{c.id}</code> · Workspace <code>{c.startup_id}</code> · Approved {date(c.approved_at)}</p></span></div><StatusPill>Approved template</StatusPill></div><div className="admin-lifecycle-strip"><span className="admin-lifecycle-step is-current"><Check/>Template approved</span></div>
 <div className="admin-metric-grid" style={{marginTop:16}}><MetricCard icon={Check} label="Template approval" value={date(c.approved_at)} detail="Recorded approval"/><MetricCard icon={Mail} label="Delivery records" value={campaign.data[1].pagination.total} detail="Recorded campaign claims" tone="teal"/><MetricCard icon={Mail} label="SES delivery rate" value="Unavailable" tone="green"/><MetricCard icon={Activity} label="Replies & opt-outs" value="Unavailable" detail="No campaign-level attribution" tone="amber"/></div></section><div className="admin-content-grid overview-grid"><Panel title="Campaign controls" subtitle="Execution and approvals"><p className="admin-footnote">Batch scheduling, sample approvals and pause/resume are unavailable.</p></Panel><Panel title="Readiness, plan & controls"><div className="admin-profile-kv"><div><span>Billing cycle</span><strong>{date(c.cycle)}</strong></div><div><span>Approval recorded</span><strong>{date(c.approved_at)}</strong></div></div></Panel></div><DirectoryPanel title="Campaign deliveries"  columns={cols.deliveries} load={(q,s)=>api.email.deliveries(id,q,s)}/></>}</>;
 }
 const m=summary.data?.data;
 return <><PageHeading eyebrow="EMAIL OPERATIONS" title="Email campaign management" description="Monitor submissions, campaign approvals and recorded follow-ups." action={control}/>
 {m?<div className="admin-metric-grid">{tab==='followups'?<><MetricCard icon={Activity} label="Waiting" value={m.waiting??0}/><MetricCard icon={Check} label="Completed without reply" value={m.completed_no_reply??0} tone="teal"/></>:<><MetricCard icon={Mail} label="Initial submissions" value={m.initial_submissions} detail={`Follow-ups: ${m.allowance_usage.firstFollowUps} first, ${m.allowance_usage.secondFollowUps} second`}/><MetricCard icon={Check} label="Approved outreach" value={m.approved_outreach} tone="green"/><MetricCard icon={Activity} label="Recorded replies" value={m.recorded_replies} tone="teal"/></>}</div>:<Feedback state={summary}/>}
 <Tabs items={[[ 'email','Email activity'],['campaigns','Campaigns'],['followups','Follow-ups']]} value={tab} onChange={setTab}/><DirectoryPanel key={tab} title={{email:'Email activity',campaigns:'Campaign registry',followups:'Follow-up monitoring'}[tab]} params={params} search={tab==='campaigns'?'':search} dataset={{email:'email-activity',campaigns:'email-campaigns',followups:'followups'}[tab]} load={{email:api.email.list,campaigns:api.email.campaigns,followups:api.email.followups}[tab]} columns={cols[tab]} onOpen={tab==='campaigns'?r=>setId(r.id):null}/></>;
}
