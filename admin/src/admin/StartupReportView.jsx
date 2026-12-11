import {useState} from 'react';
import {ArrowLeft,Target,Users,Mail,Activity} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {MetricCard,StatusPill,Panel} from './AdminPresentation.jsx';
import {cols,Tabs,DirectoryPanel,Mutation} from './DirectoryPanel.jsx';
import {api} from '../services/api.js';
import {useAdminData} from '../hooks/useAdminData.js';
import {pretty} from '../utils/format.js';
import {usePeriod} from '../hooks/usePeriod.jsx';
import {Feedback} from '../components/states/Feedback.jsx';
export function StartupReportView({id,workspace,onBack}){
 const {params,control}=usePeriod(),[tab,setTab]=useState('users');
 const state=useAdminData(s=>Promise.all([api.startups.report(id,params,s),(workspace?api.workspaces:api.startups).detail(id,{},s)]),[id,params]);
 if(!state.data)return <Feedback state={state}/>;
 const [report,detail]=state.data,w=detail.data,m=report.data;
 return <><div className="admin-profile-topbar"><Button variant="outline" size="sm" onClick={onBack}><ArrowLeft/>Back to {workspace?'workspaces':'startups'}</Button><div className="admin-heading-action">{control}<Mutation label={w.status==='active'?'Suspend workspace':'Activate workspace'} run={()=>api.status(id,w.status==='active'?'suspended':'active')} after={state.retry}/></div></div>
 <section className="admin-panel"><div className="admin-panel-heading"><div className="admin-company-cell"><span className="admin-company-mark">{(w.company_name||'—')[0]}</span><span><h2>{w.company_name||'Unnamed workspace'} · Activity &amp; Engagement Report</h2><p>ID <code>{id}</code> · Founder {w.founder_name||'Unavailable'} · Plan <strong>{pretty(w.plan_code)}</strong></p></span></div><StatusPill>{pretty(w.status)}</StatusPill></div>
 <div className="admin-metric-grid"><MetricCard icon={Target} label="Qualified prospects" value={m.qualified} detail="Current inventory"/><MetricCard icon={Users} label="Decision-makers" value={m.current_contacts} tone="teal"/><MetricCard icon={Mail} label="Replies" value={m.recorded_replies} tone="green"/><MetricCard icon={Activity} label="Active days" value={m.engagement.active_utc_days} tone="amber"/></div></section>
 <div className="admin-content-grid overview-grid"><Panel title="Detailed startup activity metrics" subtitle="Recorded workspace operations"><table className="admin-data-table"><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>{[['ICPs',m.icps],['Research allowance items by cycle start',m.allowance_usage.prospects],['Decision-makers',m.current_contacts],['Initial submissions',m.initial_submissions],['Recorded replies',m.recorded_replies]].map(([label,value])=><tr key={label}><td>{label}</td><td>{value}</td></tr>)}</tbody></table></Panel><Panel title="Engagement breakdown" subtitle="Activity in the selected UTC period"><div className="admin-profile-kv"><div><span>Active days</span><strong>{m.engagement.active_utc_days}</strong></div><div><span>Recorded activities</span><strong>{m.engagement.recorded_activities}</strong></div><div><span>Most-used feature</span><strong>{pretty(m.engagement.most_used_feature)}</strong></div></div></Panel></div>
 <Tabs items={[[ 'users','Workspace users'],['usage','Recorded usage'],['subscriptions','Subscriptions']]} value={tab} onChange={setTab}/>
 <DirectoryPanel key={tab} title={pretty(tab)} load={(q,s)=>api.startups[tab](id,q,s)} columns={cols[tab]}/></>;
}
