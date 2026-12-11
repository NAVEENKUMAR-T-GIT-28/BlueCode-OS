import {live,useFounderRead,RequestState} from "../context/FounderContext";

import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CircleStop,
  Compass,
  Mail,
  Search,
  Sparkles,
  Users,
  Target,
  ShieldCheck,
  Clock,
  XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { api } from "../api";
import { usePrototype } from "../context/PrototypeContext";
import { PageHeader, Pill } from "../components/UI";

const getScore = (prospect) =>
  Number(prospect.score ?? prospect.icpFitScore ?? 0);

const getPriority = (score) => {
  if (score >= 90) return "Hot";
  if (score >= 70) return "High";
  if (score >= 50) return "Medium";
  return "Low";
};

export default function NextBestAction() {
  const { prospects = [], bookingUrl } = usePrototype();

  const [approval,setApproval]=useState(null);
  useEffect(()=>{if(live)return;let active=true;api("/outreach/approval-status").then(v=>{if(active)setApproval(v)}).catch(()=>{});return()=>{active=false}},[]);
  const request=useFounderRead("/next-best-action");
  if(request.loading||request.error)return <RequestState request={request}/>;
  const pending=approval?.approvalsAvailable===true?Math.max(0,approval.requiredApprovals-approval.approvedDrafts):null;

  // Exclude low-fit prospects from the eligible targeting count.
  const eligibleProspects = prospects
    .filter((prospect) => getScore(prospect) >= 50)
    .sort((a, b) => getScore(b) - getScore(a));

  const priorityProspects = eligibleProspects.filter(
    (prospect) => getScore(prospect) >= 70
  );

  const featuredProspect = request.data?.featured ?? eligibleProspects[0];

  const companyName = featuredProspect
    ? featuredProspect.company || featuredProspect.name || "your selected company"
    : "your selected company";

  const companyIndustry =
    featuredProspect?.industry || "the company's industry";

  const companyId = featuredProspect?.id || "p1";

  const positive = live ? (request.data?.positiveProspectId?[{id:request.data.positiveProspectId}]:[]) : prospects.filter(p=>p.intent === "Positive" && !p.bookingLinkSent);
  const picks = [
    {icon:Search,title:"Review high-priority prospects",detail:"Check company fit and evidence before targeting.",to:"/prospects",label:"View prospects"},
    {icon:Target,title:"Review qualified leads",detail:"Prioritize accounts aligned with your ICP.",to:"/leads",label:"View leads"},
    {icon:Users,title:"Confirm decision makers",detail:"Validate business contacts before outreach.",to:"/decision-makers",label:"Review contacts"},
    {icon:Mail,title:"Review campaign approvals",detail:live?"Campaign approval is unavailable.":pending===null?"Check campaign status.":`${pending} required approvals remaining.`,to:"/outreach",label:"Review emails"},
    {icon:CalendarDays,title:"Review interested prospects",detail:"Check positive replies and booking status.",to:positive[0]?"/outreach?prospect="+encodeURIComponent(positive[0].id)+"&review=1":"/pipeline",label:"Review interest"},
    {icon:Clock,title:"Monitor follow-ups",detail:"Review reminders and stopped sequences.",to:"/follow-ups",label:"View follow-ups"},
    {icon:CheckCircle2,title:"Prepare for booked meetings",detail:"Review confirmed meetings and prospect context.",to:"/pipeline?filter=booked",label:"View pipeline"},
  ];

  return (
    <div className="next-best-action-page">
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
              <strong>{request.data?.eligible??eligibleProspects.length}</strong>
              <span>Companies eligible for targeting</span>
            </div>
          </div>

          <div className="nba-daily-stat">
            <div className="nba-stat-icon">
              <CheckCircle2 size={20} />
            </div>
            <div>
              <strong>{request.data?.priority??priorityProspects.length}</strong>
              <span>High-priority prospects</span>
            </div>
          </div>

          <div className="nba-daily-stat">
            <div className="nba-stat-icon">
              <Clock size={20} />
            </div>
            <div>
              <strong>{pending ?? "—"}</strong>
              <span>Sample approvals remaining</span>
            </div>
          </div>
        </div>

        <div className="nba-daily-recommendation">
          <div className="nba-recommendation-copy">
            <Pill tone="blue">Today's recommendation</Pill>

            <h3>
              {request.data?.eligible??eligibleProspects.length} companies can be targeted today
            </h3>

            <p>
              Start with high-fit companies, validate their available
              information, and personalize your outreach. Low-fit prospects
              are excluded from this targeting recommendation.
            </p>
          </div>

          <Link className="button button-primary" to="/prospects">
            View prospects <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      <section className="panel nba-approval-panel"><div className="nba-approval-heading"><div className="nba-feature-icon"><Mail size={23}/></div><div className="nba-approval-heading-copy"><div className="eyebrow">CAMPAIGN APPROVAL</div><h2>{pending===null?"Review campaign status":pending===0?"Required approvals complete":`${pending} sample approvals remaining`}</h2><p>Review emails centrally in Outreach. {live ? "Founder campaign scheduling is unavailable." : "Eligible campaigns are scheduled automatically after the required approvals."}</p></div><Link className="button button-primary" to="/outreach">Review outreach <ArrowRight size={16}/></Link></div></section>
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

            <Link className="button button-secondary" to={pick.to}>
              {pick.label} <ArrowRight size={15} />
            </Link>
          </div>
        ))}
      </div>

      <div className="caution-note large-caution">
        <Sparkles size={17} />
        <span>
          This page currently uses prototype data.
          Live recommendations, AI-generated personalized drafts, persistent
          approvals, and email sending require backend and service integration.
        </span>
      </div>
    </div>
  );
}
