"use client";
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import {useFounderRead} from "../../shared/hooks/useFounderRead.js";
import {liveApiEnabled} from "../../config/passive.js";
import {RequestState} from "./RequestState.jsx";

import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Mail,
  Search,
  Sparkles,
  Users,
  Target,
  Clock,
} from "lucide-react";
import Link from "next/link";
import {dashboardView,nextReview} from "./dashboardView.js";
import { PageHeader, Pill } from "../../shared/components/ui/UI.jsx";

export default function NextBestAction() {
  const request=useFounderRead('/dashboard?view=actions');
  const readEnabled=request.enabled===true||liveApiEnabled;
  if(readEnabled&&(request.isPending||request.error||!request.data))return request.isPending&&!request.error?<WorkspaceSkeleton view="next-best-action"/>:<RequestState request={request} scope="results"/>;
  const {qualified,high,due}=dashboardView(request.data);
  const next=readEnabled?nextReview(request.data):{text:'Workspace metrics unavailable — review saved evidence',to:'/prospects',label:'View prospects'};
  const picks = [
    {icon:Search,title:"Review high-priority prospects",detail:"Check company fit and evidence before targeting.",to:"/prospects",label:"View prospects"},
    {icon:Target,title:"Review qualified leads",detail:"Prioritize accounts aligned with your ICP.",to:"/leads",label:"View leads"},
    {icon:Users,title:"Confirm decision makers",detail:"Validate business contacts before outreach.",to:"/decision-makers",label:"Review contacts"},
    {icon:Mail,title:"Review draft revisions",detail:"Approve individual drafts and review mail history.",to:"/outreach",label:"Review emails"},
    {icon:CalendarDays,title:"Review interested prospects",detail:"Check positive replies and booking status.",to:"/pipeline",label:"Review interest"},
    {icon:Clock,title:"Monitor follow-ups",detail:"Review reminders and stopped sequences.",to:"/follow-ups",label:"View follow-ups"},
    {icon:CheckCircle2,title:"Prepare for booked meetings",detail:"Review confirmed meetings and prospect context.",to:"/pipeline?filter=booked",label:"View pipeline"},
  ];

  return (
    <div className="next-best-action-page">
      {!readEnabled&&<p role="status">Passive mode — workspace metrics unavailable.</p>}
      <PageHeader
        eyebrow="RECOMMENDED NEXT STEP"
        title="Next Best Action"
        description="Review priority accounts, follow-ups and outreach based on your workspace records."
      />

      {/* Daily recommendation */}
      <section className="panel nba-daily-panel">
        <div className="nba-daily-heading">
          <div className="nba-feature-icon">
            <Sparkles size={24} />
          </div>

          <div className="nba-daily-heading-copy">
            <div className="eyebrow">YOUR DAILY SALES PLAN</div>
            <h2>What should you focus on today?</h2>
            <p>
              Prioritize qualified prospects and review the suggested
              outreach before sending.
            </p>
          </div>
        </div>

        <div className="nba-daily-stats">
          <div className="nba-daily-stat">
            <div className="nba-stat-icon">
              <Target size={20} />
            </div>
            <div>
              <strong>{qualified}</strong>
              <span>Qualified companies</span>
            </div>
          </div>

          <div className="nba-daily-stat">
            <div className="nba-stat-icon">
              <CheckCircle2 size={20} />
            </div>
            <div>
              <strong>{high}</strong>
              <span>High-priority prospects</span>
            </div>
          </div>

          <div className="nba-daily-stat">
            <div className="nba-stat-icon">
              <Clock size={20} />
            </div>
            <div>
              <strong>{due}</strong>
              <span>Follow-ups due</span>
            </div>
          </div>
        </div>

        <div className="nba-daily-recommendation">
          <div className="nba-recommendation-copy">
            <Pill tone="blue">Today's recommendation</Pill>

            <h3>
              {next.text}
            </h3>

            <p>
              Start with high-fit companies, validate their available
              information, and personalize your outreach. Low-fit prospects
              are excluded from this targeting recommendation.
            </p>
          </div>

          <Link className="button button-primary" href={next.to}>
            {next.label} <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      <section className="panel nba-approval-panel"><div className="nba-approval-heading"><div className="nba-feature-icon"><Mail size={23}/></div><div className="nba-approval-heading-copy"><div className="eyebrow">OUTREACH APPROVAL</div><h2>Review individual drafts</h2><p>Campaign scheduling is unavailable. Approval alone never sends an email.</p></div><Link className="button button-primary" href="/outreach">Review outreach <ArrowRight size={16}/></Link></div></section>
      {/* Existing action playbook */}
      <div className="section-title-row">
        <div>
          <h2>Action playbook</h2>
          <p>Choose the action that matches the current context.</p>
        </div>
      </div>

      <div className="nba-list">
        {picks.map((pick, index) => (
          <div className="nba-row" key={pick.title}>
            <div className="nba-number">
              {String(index + 1).padStart(2, "0")}
            </div>

            <div className="nba-icon">
              <pick.icon size={19} />
            </div>

            <div className="nba-copy">
              <strong>{pick.title}</strong>
              <p>{pick.detail}</p>
            </div>

            <Link className="button button-secondary" href={pick.to}>
              {pick.label} <ArrowRight size={15} />
            </Link>
          </div>
        ))}
      </div>

      <div className="caution-note large-caution">
        <Sparkles size={17} />
        <span>
          These suggestions use saved workspace counts. Review current eligibility and approvals before sending.
        </span>
      </div>
    </div>
  );
}
