import { StateMessage } from "../../shared/components/ui/AsyncStates.jsx";
import Link from 'next/link';
import {ArrowRight, Clock3, Target} from 'lucide-react';
import {dashboardUsage, display} from './dashboardView.js';
import './DashboardSections.css';

const usageRows = [['prospects','Prospect discovery'],['qualified','Qualified prospects'],['dm','Decision makers'],['reply','Reply emails']];
export function UsageCard({usage, subscription}) {
  const end = dateLabel(subscription?.ends_at);
  return <section className="panel dash-section" aria-labelledby="dash-usage-title">
    <div className="panel-heading"><div><h2 id="dash-usage-title">Subscription usage</h2><p>{subscription?.plan_code || 'Plan unavailable'} · {subscription?.status || 'Status unavailable'}{end && ` · Ends ${end}`}</p></div><Link className="inline-link" href="/plans-pricing">View plan <ArrowRight size={15} aria-hidden="true"/></Link></div>
    <div className="dash-usage-grid">{usageRows.map(([key,label])=>{const row=dashboardUsage(usage,key);return <div className="dash-usage-item" key={key}><h3>{label}</h3>{row ? <><p className="dash-balance"><strong>{row.remaining}</strong> / {row.limit} remaining</p>{row.limit>0&&<div className="dash-track" role="img" aria-label={`${label}: ${row.consumed} consumed, ${row.reserved} reserved, ${row.remaining} remaining of ${row.limit}`}><span style={{width:`${row.consumed/row.limit*100}%`}}/><span className="dash-reserved" style={{width:`${row.reserved/row.limit*100}%`}}/></div>}<p className="dash-small">{row.consumed} consumed · {row.reserved} reserved</p></>:<p>Unavailable</p>}</div>})}</div>
    <p className="dash-small">Outreach email allowance is shown in Email submissions below. Reply allowance is separate.</p>
  </section>;
}
export function PilotProgress({pilot}) {
  const rows=[['Accounts researched',pilot?.total,50],['Qualified accounts',pilot?.qualified,25],['Prospects with outreach drafts',pilot?.drafts,15]];
  return <section className="panel dash-section" aria-labelledby="dash-pilot-title"><div className="panel-heading"><div><h2 id="dash-pilot-title">15-day pilot progress</h2><p>Recorded trial-period progress against pilot targets.</p></div><Link href="/pipeline" className="inline-link">View pilot scorecard <ArrowRight size={15} aria-hidden="true"/></Link></div><div className="dash-pilot-grid">{rows.map(([label,value,target])=><div key={label}><h3>{label}</h3><p className="dash-balance"><strong>{display(value)}</strong> / {target}</p>{Number.isSafeInteger(value)&&value>=0?<div className="dash-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(value,target)} aria-valuetext={`${value} of ${target}`}><span style={{width:`${Math.min(100,value/target*100)}%`}}/></div>:<p className="dash-small">Progress unavailable</p>}</div>)}</div><p className="dash-small">Targets are not guarantees. Draft totals count distinct prospects.</p></section>;
}
export function Engagement({metrics, due}) {
  const rows=[['Contacted',metrics.contacted],['Recorded opens',metrics.opened],['Recorded clicks',metrics.clicked],['Replies',metrics.replies],['Follow-ups due',due],['Booked meetings',metrics.booked]];
  const outcomes=[['Positive',metrics.positive],['Neutral',metrics.neutral],['Negative',metrics.negative],['Unknown',metrics.unknown]];
  return <section className="panel dash-section" aria-labelledby="dash-engagement-title"><div className="panel-heading"><div><h2 id="dash-engagement-title">Outreach engagement</h2><p>Recorded activity and reply outcomes</p></div><Link href="/pipeline" className="inline-link">View pipeline <ArrowRight size={15} aria-hidden="true"/></Link></div><dl className="dash-engagement-grid">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{display(value)}</dd></div>)}</dl><h3>Reply outcomes</h3><dl className="dash-outcomes">{outcomes.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{display(value)}</dd></div>)}</dl>{[metrics.opened,metrics.clicked,metrics.replies].every(v=>v===0)&&<p className="dash-empty">No recorded opens, clicks or replies yet.</p>}<p className="dash-small">Pixel loads and link requests can be automated.</p></section>;
}
export function dateLabel(value, time=false) {
  if(typeof value!=='string'||!value.trim())return null;
  const date=new Date(value);if(!Number.isFinite(date.getTime()))return null;
  return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',...(time?{timeStyle:'short'}:{})}).format(date);
}
export function PriorityEmpty({available,high}) {return <div className="dash-empty"><Target size={24} aria-hidden="true"/><strong>{available?'No priority prospects to display':'Priority prospects unavailable'}</strong>{available&&Number.isSafeInteger(high)&&high>0&&<p>{high} high-fit account{high===1?'':'s'} recorded. No priority prospect details returned.</p>}</div>;}
export function RecentActivity({activities,available}) {return <section className="panel dash-section" aria-labelledby="dash-activity-title"><div className="panel-heading"><div><h2 id="dash-activity-title">Recent activity</h2><p>Latest recorded workspace changes</p></div><Clock3 size={18} aria-hidden="true"/></div>{!activities.length?<StateMessage kind={available?"empty":"unavailable"} title={available?"No recent activity":"Activity unavailable"}/>:<div className="activity-list">{activities.slice(0,4).map(a=><div className="activity-row" key={a.id}><div className="activity-dot"><Clock3 size={15} aria-hidden="true"/></div><div><strong>{typeof a.title==='string'?a.title:'Workspace activity'}</strong><p>{typeof a.detail==='string'?a.detail:''}</p><small>{dateLabel(a.created_at,true)||'Time unavailable'}</small></div></div>)}</div>}</section>;}
