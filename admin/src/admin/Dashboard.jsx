import {mapOperatingTrend,mapRecordedFeatures} from '../services/api-mappers.js';
import {usePeriod} from '../hooks/usePeriod.jsx';
import {Activity,ArrowRight,Building2,Sparkles,Target,Zap,Mail} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api} from '../services/api.js';
import {useAdminData} from '../hooks/useAdminData.js';
import {money,date,pretty} from '../utils/format.js';
import {PageHeading,MetricCard,Panel,TrendChart,FeatureChart,getAdminGreeting} from './AdminPresentation.jsx';

import {Feedback} from '../components/states/Feedback.jsx';
export function Dashboard({onNavigate,search}){
 const {params,control}=usePeriod();
 const state=useAdminData(signal=>Promise.all([api.dashboard.summary(params,signal),api.dashboard.trends(params,signal),api.dashboard.features(params,signal),api.dashboard.recent({...params,pageSize:4,...(search&&{search})},signal)]),[params,search]);
 const [summary,trend,features,recent]=state.data||[];
 const s=summary?.data||{},mix=s.subscription_status_counts||{};
 return <><PageHeading eyebrow="PLATFORM OVERVIEW" title={getAdminGreeting()} description="A clear view of founder engagement, platform usage and operating costs." action={control}/>
 {!state.data?<Feedback state={state}/>:<>
 <div className="admin-metric-grid">
 <MetricCard icon={Building2} label="Registered startups" value={s.registered_workspaces} detail={s.active_workspaces+' active workspaces'} />
 <MetricCard icon={Sparkles} label="Recorded workflow cost" value={money(s.recorded_cost_inr)} detail="Recorded usage · INR" tone="teal"/>
 <MetricCard icon={Target} label="Prospects researched" value={s.allowance_usage.prospects} detail="Charged items by cycle start" tone="green"/>
 <MetricCard icon={Zap} label="Hunter credits used" value={s.reported_hunter_credits??'Unavailable'} detail="Provider-reported credits" tone="teal"/>
 <MetricCard icon={Mail} label="Email drafts generated" value={s.draft_generation_units} detail="Recorded draft generation" tone="amber"/>
 </div><div className="admin-content-grid overview-grid">
 <Panel title="Workflow operating cost" subtitle="Recorded cost over the selected UTC period" className="admin-chart-panel"><div className="admin-chart-summary"><strong>{money(s.recorded_cost_inr)}</strong></div>{trend.data.days.length?<TrendChart metric="cost" formatter={money} data={mapOperatingTrend(trend.data.days)}/>:<p className="admin-empty-cell">No recorded usage in this period.</p>}</Panel>
 <Panel title="Feature activity" subtitle="Most-used founder workflow actions">{Object.keys(features.data.features).length?<FeatureChart data={mapRecordedFeatures(features.data.features)}/>:<p className="admin-empty-cell">No recorded feature activity.</p>}</Panel></div>
 <div className="admin-content-grid overview-grid"><Panel title="Hunter credits used" subtitle="Provider-reported credits in the selected UTC period"><div className="admin-chart-summary"><strong>{s.reported_hunter_credits??'Unavailable'}</strong><span>{s.requests_reporting_credits} requests reporting credits</span></div><p className="admin-footnote">Daily credit totals are unavailable.</p></Panel><Panel title="SES cost" subtitle="Amazon SES email delivery cost"><div className="admin-chart-summary"><strong>Unavailable</strong></div><p className="admin-footnote">SES billing is not connected.</p></Panel></div>
 <div className="admin-content-grid overview-lower-grid"><Panel title="Founder activity" subtitle="Recent workspace engagement at a glance" action={<Button variant="ghost" size="sm" onClick={()=>onNavigate('/activity')}>View activity <ArrowRight/></Button>}><div className="admin-activity-list">{recent.data.map(row=><div className="admin-activity-row" key={row.id}><span className="admin-activity-icon"><Activity/></span><div><strong>{pretty(row.kind)}</strong><p>Workspace {row.startup_id}</p></div><span className="admin-activity-time">{date(row.created_at)}</span></div>)}{!recent.data.length&&<p className="admin-empty-cell">No matching activity.</p>}</div></Panel>
 <Panel title="Subscription snapshot" subtitle="Current recorded assignments" action={<Button variant="ghost" size="sm" onClick={()=>onNavigate('/subscriptions')}>Subscriptions <ArrowRight/></Button>}><div className="admin-subscription-snapshot"><div><span>Active subscriptions</span><strong>{mix.active??0}</strong></div><div><span>Trials in progress</span><strong>{mix.trialing??0}</strong></div></div></Panel></div></>}</>;
}
