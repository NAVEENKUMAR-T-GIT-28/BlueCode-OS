import {useState} from "react";
import {post} from "../api";
import {useFounderRead,RequestState} from "../context/FounderContext";
import { Activity, ArrowRight, ArrowUpRight, Building2, CheckCircle2, Clock3, Compass, Mail, Sparkles, Target, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import { PageHeader, Pill, StatCard } from "../components/UI";

export default function Dashboard() {
  const state=usePrototype();
  const subscription=useFounderRead('/subscriptions/current');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function respond(path){
    setBusy(true);
    try{await post(path,{});subscription.retry();request.retry();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const request=useFounderRead('/dashboard?view=founder');
  if(request.loading||request.error)return <RequestState request={request}/>;
  const {pilot,messages,usage}=request.data;
  const {account,icp,outreach=[]}=state;
  const counts=request.data?.counts;
  const prospects=request.data?.priorityProspects??state.prospects??[];
  const activities=request.data?.activities??state.activities??[];
  const high = counts?.qualified ?? prospects.filter(p => p.score >= 70).length;
  const qualified = counts?.qualified ?? prospects.filter(p => p.score >= 70).length;
  const selectedOutreach=pilot?.drafts??0;
  const due = counts?.followUpsDue ?? prospects.filter(p => p.status.toLowerCase().includes("follow-up")).length;
  const contacted = counts?.contactedStage ?? prospects.filter(p => ["Contacted", "Interested", "Follow-up due", "Meeting requested", "Meeting booked"].includes(p.status) || String(p.status).toLowerCase().includes("follow-up")).length;
  const steps = [
    { label: "Define your ICP", detail: "Target the right companies and roles", done: true, to: "/icp-builder", icon: Target },
    { label: "Review priority prospects", detail: "Understand fit and available context", done: false, to: "/prospects", icon: Building2 },
    { label: "Approve outreach drafts", detail: "Review before any real sending", done: false, to: "/outreach", icon: Mail }
  ];
  return <div>
    <PageHeader eyebrow="FOUNDER WORKSPACE" title={`Welcome, ${account?.name?.trim() || "Founder"}.`} description={request.data?.subscription ? [state.startup?.companyName,request.data.subscription.plan_code+" · "+request.data.subscription.status,state.bookingUrl && "Booking link saved"].filter(Boolean).join(" · ") : "A clear view of who to focus on, why it matters, and what to do next."} action={<Link className="button button-primary" to="/prospects"><Sparkles size={16} /> Explore prospects</Link>} />
    {subscription.data?.trialEligible&&!subscription.data.trialOfferDismissed&&<section className="panel">
      <h2>Start your 15-day trial</h2>
      <button className="button button-primary" disabled={busy} onClick={()=>respond('/subscriptions/claim-trial')}>Claim free trial</button>
      <button className="button button-secondary" disabled={busy} onClick={()=>respond('/onboarding/dismiss-trial')}>Not now</button>
      {error&&<p role="alert">{error}</p>}
    </section>}
    <div className="welcome-panel"><div className="welcome-content"><div className="welcome-chip"><Sparkles size={14} /> YOUR SALES INTELLIGENCE BRIEF</div><h2>Turn your ICP into your next best conversation.</h2><p>{icp?.name || "Primary ICP"} is the current profile. Review the highest-fit accounts first, validate the context, then approve relevant outreach.</p><div className="welcome-actions"><Link to="/next-best-action" className="button button-white">View next best action <ArrowRight size={16} /></Link><Link to="/icp-builder" className="welcome-text-link">Review ICP <ArrowUpRight size={15} /></Link></div></div><div className="welcome-graphic"><div className="graphic-ring ring-a" /><div className="graphic-ring ring-b" /><div className="graphic-core"><Sparkles size={31} /></div><div className="graphic-node node-a"><Target size={16} /></div><div className="graphic-node node-b"><Users size={16} /></div><div className="graphic-node node-c"><Mail size={16} /></div></div></div>
    <div className="stats-grid">
      <StatCard label="Prospects in workspace" value={(counts?.total ?? prospects.length)} note="Researched accounts" icon={Building2} />
      <StatCard label="Qualified accounts" value={high} note="Includes provisional fit in development" icon={Target} tone="violet" />
      <StatCard label="Contacted / in conversation" value={contacted} note="Initial messages accepted by Gmail" icon={Mail} tone="green" />
      <StatCard label="Follow-ups due" value={due} note="Review before taking action" icon={Clock3} tone="orange" />
    </div>
    <section className="panel"><div className="panel-heading"><h2>Email submissions</h2><Link to="/outreach">Review conversations</Link></div>
     <p>{messages.accepted} accepted by Gmail · {messages.failed} failed · {messages.uncertain} uncertain · {messages.pending} pending</p>
     <p>Acceptance does not confirm inbox delivery. Pixel loads and link requests can be automated.</p>
     <div className="email-editor-actions">{usage.categories.filter(c=>['initial','first','second','emails'].includes(c.category)).map(c=><Pill key={c.category}>{({initial:'Initial',first:'Follow-up 1',second:'Follow-up 2',emails:'Total'})[c.category]} · {c.remaining} remaining of {c.limit}</Pill>)}</div>
    </section>
    {pilot&&<section className="panel pilot-progress-panel"><div className="panel-heading"><div><h2>15-day pilot progress</h2><p>Workspace progress against the pilot targets.</p></div><Pill tone="blue">Pilot targets</Pill></div><div className="pilot-progress-grid"><div><div className="pilot-progress-label"><span>Accounts researched</span><strong>{pilot.total}/50</strong></div><div className="pilot-progress-track"><span style={{width:`${Math.min(100,pilot.total/50*100)}%`}}/></div></div><div><div className="pilot-progress-label"><span>Qualified accounts (score 70+)</span><strong>{pilot.qualified}/25</strong></div><div className="pilot-progress-track"><span style={{width:`${Math.min(100,pilot.qualified/25*100)}%`}}/></div></div><div><div className="pilot-progress-label"><span>Prospects with outreach drafts</span><strong>{selectedOutreach}/15</strong></div><div className="pilot-progress-track"><span style={{width:`${Math.min(100,selectedOutreach/15*100)}%`}}/></div></div></div><p className="analytics-footnote">Targets are not guarantees. Draft totals count distinct prospects.</p></section>}
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-heading"><div><h2>Recommended next steps</h2><p>Move from setup to founder-approved action.</p></div><Pill tone="blue">3 steps</Pill></div>
        <div className="checklist">{steps.map((s, i) => <div className="checklist-row" key={s.label}><div className={`checklist-icon ${s.done ? "done" : ""}`}>{s.done ? <CheckCircle2 size={19} /> : <s.icon size={18} />}</div><div className="checklist-copy"><strong>{s.label}</strong><span>{s.detail}</span></div><Link to={s.to} className="round-arrow" aria-label={s.label}><ArrowRight size={16} /></Link></div>)}</div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Priority prospects</h2><p>High-fit accounts in your workspace.</p></div><Link to="/leads" className="inline-link">View all <ArrowRight size={15} /></Link></div>
        <div className="priority-list">{!prospects.length && <p>No priority prospects yet.</p>}{prospects.filter(p => p.score >= 90).slice(0, 3).map(p => <Link to={`/prospects/${p.id}`} className="priority-row" key={p.id}><div className="company-avatar">{p.company.slice(0, 1)}</div><div className="priority-copy"><strong>{p.company}</strong><span>{p.person} · {p.role}</span></div><div className="score-mini"><strong>{p.score}</strong><span>fit</span></div></Link>)}</div>
      </section>
    </div>
    <div className="dashboard-grid lower-grid">
      <section className="panel">
        <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest recorded changes in this workspace.</p></div><Activity size={18} className="muted-icon" /></div>
        <div className="activity-list">{!activities.length && <p>No recent activity.</p>}{activities.slice(0, 4).map(a => <div className="activity-row" key={a.id}><div className="activity-dot"><CheckCircle2 size={15} /></div><div><strong>{a.title}</strong><p>{a.detail}</p><small>{a.time || new Date(a.created_at).toLocaleString()}</small></div></div>)}</div>
      </section>
      <section className="panel pilot-summary">
        <div className="panel-heading"><div><h2>15-day founder pilot</h2><p>What the guided pilot is designed to validate.</p></div><div className="pilot-summary-icon"><Compass size={19} /></div></div>
        <div className="pilot-targets"><div><strong>50</strong><span>accounts researched</span></div><div><strong>25</strong><span>qualified accounts</span></div><div><strong>15</strong><span>outreach prospects</span></div></div>
        <p className="muted-copy">Track progress toward the pilot targets using the counts above.</p>
        <Link to="/pipeline" className="button button-secondary button-full">View pilot scorecard <ArrowRight size={15} /></Link>
      </section>
    </div>
  </div>;
}
