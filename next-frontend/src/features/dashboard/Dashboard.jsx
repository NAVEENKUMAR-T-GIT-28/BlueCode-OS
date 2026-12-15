"use client";
import {useState} from "react";
import {canSearch} from '../discovery/discoveryProfiles.mjs';
import {dashboardView,nextAction} from "./dashboardView.js";

import {useFounderRead} from "../../shared/hooks/useFounderRead.js";
import {liveApiEnabled} from "../../config/passive.js";
import {PilotProgress,PriorityEmpty,RecentActivity} from "./DashboardSections.jsx";
import {RequestState} from "./RequestState.jsx";
import { Info, Clock3, Compass, ArrowRight, ArrowUpRight, Building2, CheckCircle2, Mail, Sparkles, Target, Users } from "lucide-react";
import Link from "next/link";
import {useAuth} from "../auth/AuthProvider.jsx";
import { PageHeader, Pill, StatCard } from "../../shared/components/ui/UI.jsx";

export default function Dashboard() {
  const auth=useAuth();
  const startup=useFounderRead("/startup?view=founder");
  const profile=useFounderRead("/icp?view=founder");
  const state={startup:startup.data?.startup,icpApproved:canSearch(profile.data?.icp),bookingUrl:startup.data?.bookingUrl};
  const subscription=useFounderRead('/subscriptions/current');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function respond(path){
    if(typeof auth.trialAction!=="function"||busy)return;
    setBusy(true);
    try{await auth.trialAction(path==='/subscriptions/claim-trial'?'claim':'dismiss');await Promise.all([subscription.refetch(),request.refetch()]);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const request=useFounderRead('/dashboard?view=founder');
  const readEnabled=request.enabled===true||liveApiEnabled;
  if(readEnabled&&(request.isPending||request.error||!request.data))return <RequestState request={request}/>;
  const data=request.data??{};
  const account=auth.data?.user, icp=profile.data?.icp;
  const {total,high,qualified,due,contacted,prospects,activities,pilot}=dashboardView(data);
  const next=nextAction({due,qualified});
  const steps = [
    { label: "Define your ICP", detail: "Target the right companies and roles", done: Boolean(icp?.id && state.icpApproved), to: "/icp-builder", icon: Target },
    { label: "Review priority prospects", detail: "Understand fit and available context", done: false, to: "/prospects", icon: Building2 },
    { label: "Approve outreach drafts", detail: "Review before any real sending", done: false, to: "/outreach", icon: Mail }
  ];
  return <div className="dashboard-redesign">
    {!readEnabled&&<p role="status" className="workspace-passive-notice"><Info size={16} aria-hidden="true"/>Passive mode — workspace metrics unavailable.</p>}
    <PageHeader eyebrow="FOUNDER WORKSPACE" title={`Welcome, ${account?.name?.trim() || "Founder"}.`} description={data.subscription ? [state.startup?.companyName,data.subscription.plan_code+" · "+data.subscription.status,state.bookingUrl && "Booking link saved"].filter(Boolean).join(" · ") : "A clear view of who to focus on, why it matters, and what to do next."} action={<Link className="button button-primary" href="/prospects"><Sparkles size={16} /> Explore prospects</Link>} />
    {subscription.data?.trialEligible&&!subscription.data.trialOfferDismissed&&<section className="panel">
      <h2>Start your 15-day trial</h2>
      <button className="button button-primary" disabled={busy||typeof auth.trialAction!=="function"} onClick={()=>respond('/subscriptions/claim-trial')}>Claim free trial</button>
      <button className="button button-secondary" disabled={busy||typeof auth.trialAction!=="function"} onClick={()=>respond('/onboarding/dismiss-trial')}>Not now</button>
      {error&&<p role="alert">{error}</p>}
    </section>}
    <div className="welcome-panel"><div className="welcome-content"><div className="welcome-chip"><Sparkles size={14} /> YOUR SALES INTELLIGENCE BRIEF</div><h2>Turn your ICP into your next best conversation.</h2><p>{icp?.name || "ICP unavailable"} — review your current profile. Review the highest-fit accounts first, validate the context, then approve relevant outreach.</p><div className="welcome-actions"><Link href="/next-best-action" className="button button-white">View next best action <ArrowRight size={16} /></Link><Link href="/icp-builder" className="welcome-text-link">Review ICP <ArrowUpRight size={15} /></Link></div></div><div className="welcome-graphic"><div className="graphic-ring ring-a" /><div className="graphic-ring ring-b" /><div className="graphic-core"><Sparkles size={31} /></div><div className="graphic-node node-a"><Target size={16} /></div><div className="graphic-node node-b"><Users size={16} /></div><div className="graphic-node node-c"><Mail size={16} /></div></div></div>
    <div className="stats-grid">
      <StatCard label="Prospects in workspace" value={total} note="Researched accounts" icon={Building2} />
      <StatCard label="Hot + High fit" value={high} note={`Qualified accounts: ${qualified} · development fit may be provisional`} icon={Target} tone="violet" />
      <StatCard label="Contacted / in conversation" value={contacted} note="Initial messages accepted by Gmail" icon={Mail} tone="green" />
      <StatCard label="Follow-ups due" value={due} note="Review before taking action" icon={Clock3} tone="orange" />
    </div>
    <PilotProgress pilot={pilot}/>
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-heading"><div><h2>Recommended next steps</h2><p>Move from setup to founder-approved action.</p></div><Pill tone="blue">3 steps</Pill></div>
        <p className="dash-small">{next.text} · <Link className="inline-link" href={next.to}>{next.label}</Link></p><div className="checklist">{steps.map((s, i) => <div className="checklist-row" key={s.label}><div className={`checklist-icon ${s.done ? "done" : ""}`}>{s.done ? <CheckCircle2 size={19} /> : <s.icon size={18} />}</div><div className="checklist-copy"><strong>{s.label}</strong><span>{s.detail}</span></div><Link href={s.to} className="round-arrow" aria-label={s.label}><ArrowRight size={16} /></Link></div>)}</div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Priority prospects</h2><p>High-fit accounts in your workspace.</p></div><Link href="/leads" className="inline-link">View all <ArrowRight size={15} /></Link></div>
        <div className="priority-list">{!prospects.length && <PriorityEmpty available={Array.isArray(data.priorityProspects)} high={high}/>}{prospects.map(p => <Link href={`/prospects?prospectId=${encodeURIComponent(p.id)}`} className="priority-row" key={p.id}><div className="company-avatar">{p.company.slice(0, 1)}</div><div className="priority-copy"><strong>{p.company}</strong><span>{[p.person,p.role].filter(Boolean).join(" · ") || "Contact unavailable"}</span></div><div className="score-mini"><strong>{p.score}</strong><span>fit</span></div></Link>)}</div>
      </section>
    </div>
    <div className="dashboard-grid lower-grid">
      <RecentActivity activities={activities} available={Array.isArray(data.activities)}/>
      <section className="panel pilot-summary">
        <div className="panel-heading"><div><h2>15-day founder pilot</h2><p>What the guided pilot is designed to validate.</p></div><div className="pilot-summary-icon"><Compass size={19} /></div></div>
        <div className="pilot-targets"><div><strong>50</strong><span>accounts researched</span></div><div><strong>25</strong><span>qualified accounts</span></div><div><strong>15</strong><span>outreach prospects</span></div></div>
        <p className="muted-copy">Track progress toward the pilot targets using the counts above.</p>
        <Link href="/pipeline" className="button button-secondary button-full">View pilot scorecard <ArrowRight size={15} /></Link>
      </section>
    </div>
  </div>;
}
