"use client";
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import { LoadingState, StateMessage } from "../../shared/components/ui/AsyncStates.jsx";
import {livePipelineRow,livePipelineMetrics,pipelinePage,pipelineFilter} from "./pipelineView.js";
import {useFounderList,ListControls} from "./FounderList.jsx";
import {liveApiEnabled} from "../../config/passive.js";

import { useState } from "react";
import {
  Activity,
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock3,
  MessageCircle,
  Search,
  Send,
  Target,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";

import "./Pipeline.css";

const pipelineStages = [
  { label: "Ready to contact", number: "01" },
  { label: "Contacted", number: "02" },
  { label: "Interested", number: "03" },
  { label: "Booking link sent", number: "04" },
  { label: "Meeting booked", number: "05" },
];

function getStageClass(stage) {
  if (stage === "Meeting booked") return "success";
  if (stage === "Unavailable") return "muted";
  if (stage === "Not interested") return "muted";
  if (stage === "Booking link sent") return "booking";
  if (stage === "Interested") return "positive";
  if (stage === "Contacted") return "contacted";
  return "ready";
}

function MetricCard({ icon: Icon, label, value, description, tone }) {
  return (
    <article className="meeting-metric-card">
      <div className={`meeting-metric-icon ${tone}`}>
        <Icon size={21} aria-hidden="true" />
      </div>

      <div className="meeting-metric-label">{label}</div>
      <div className="meeting-metric-value">{value}</div>

      <div className="meeting-metric-description">
        {description}
      </div>
    </article>
  );
}

export default function Pipeline() {
  const params=useSearchParams();
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState(()=>pipelineFilter(params.get("filter")));
  const list=useFounderList("/pipeline",{q:search,filter},10);
  const readEnabled=list.enabled===true||liveApiEnabled;
  const validPage=pipelinePage(list.data);
  const enrichedProspects=validPage&&!list.error?list.rows.map(livePipelineRow):[];
  const visibleProspects=enrichedProspects;
  const metrics=livePipelineMetrics(list.data?.summary);
  const stageCounts=pipelineStages.map(stage=>({...stage,count:metrics.stages[stage.label]}));
  const knownStages=stageCounts.filter(s=>s.label!=="Meeting booked");
  const total=knownStages.every(s=>typeof s.count==="number")?knownStages.reduce((a,s)=>a+s.count,0):null;
  if(readEnabled&&list.isPending&&!list.error&&!list.data)return <WorkspaceSkeleton view="pipeline"/>;
  return (
    <main className="meeting-page">
      <ListControls list={list}/><header className="meeting-page-header">
        <div className="meeting-header-copy">
          <div className="meeting-eyebrow">
            <CalendarCheck size={15} />
            SALES WORKSPACE
          </div>

          <h1>Pipeline &amp; Analytics</h1>

          <p>
            Track your prospects from first contact to a
            confirmed meeting. See what needs attention next.
          </p>
        </div>

        <div className="meeting-header-actions">
          <Link
            href="/settings"
            className="meeting-secondary-button"
          >
            <CalendarClock size={17} />
            Booking settings
          </Link>

          <Link
            href="/outreach"
            className="meeting-primary-button"
          >
            <Send size={17} />
            Start outreach
          </Link>
        </div>
      </header>

      {!readEnabled && <div className="meeting-demo-notice">
        <Activity size={18} />

        <div>
          <strong>Passive workspace · No live data</strong>
          <span>
            Hunter, AI, email, and calendar connections are
            not connected. Metrics are unavailable.
          </span>
        </div>
      </div>}

      <section className="meeting-section">
        <div className="meeting-section-heading">
          <div>
            <h2>Meeting performance</h2>
            <p>
              The key numbers that show progress toward booked meetings.
            </p>
          </div>
        </div>

        <div className="meeting-metrics-grid">
          <MetricCard
            icon={MessageCircle}
            label="Positive replies"
            value={metrics.positiveReplies}
            description="Prospects with positive reply intent"
            tone="purple"
          />

          <MetricCard
            icon={Send}
            label="Booking links sent"
            value={metrics.bookingLinksSent}
            description={"Submitted messages matching the current booking URL; older links may be missing"}
            tone="blue"
          />

          <MetricCard
            icon={CalendarCheck}
            label="Meetings booked"
            value={metrics.meetingsBooked??'Unavailable'}
            description="No verified meeting integration"
            tone="green"
          />

          <MetricCard
            icon={Clock3}
            label="Follow-ups due"
            value={metrics.followUpsNeeded}
            description="Eligible for follow-up, maximum two"
            tone="orange"
          />
        </div>
      </section>

      <section className="meeting-section">
        <div className="meeting-section-heading">
          <div>
            <h2>Journey to a meeting</h2>
            <p>
              Recorded active stages; bar proportions exclude unavailable meeting counts.
            </p>
          </div>
        </div>

        <div
          className="meeting-pipeline"
          aria-label="Prospect pipeline stages"
        >
          {stageCounts.map((stage, index) => (
            <div
              className="meeting-pipeline-stage"
              key={stage.label}
            >
              <div className="meeting-pipeline-stage-top">
                <span className="meeting-pipeline-count">{stage.count}</span>
              </div>

              <div className="meeting-pipeline-label">
                {stage.label}
              </div>

              <div className="meeting-pipeline-track">
                <div
                  className={`meeting-pipeline-fill stage-${index}`}
                  style={{
                    width: `${
                      total && typeof stage.count === "number"
                        ? (stage.count / total) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        {enrichedProspects.some(
          (prospect) => prospect.pipelineStage === "Not interested"
        ) && (
          <p className="meeting-pipeline-note">
            Stopped prospects are excluded from the active stages.
          </p>
        )}
      </section>

      <section className="meeting-section">
        <div className="meeting-section-heading">
          <div>
            <h2>Prospects &amp; next actions</h2>
            <p>
              Review each prospect and continue with the appropriate next step.
            </p>
          </div>

          <Link
            href="/follow-ups"
            className="meeting-text-link"
          >
            View follow-ups <ArrowRight size={16} />
          </Link>
        </div>

        <div className="meeting-prospect-toolbar">
          <label className="meeting-search">
            <Search size={17} aria-hidden="true" />

            <input
              type="search"
              placeholder="Search company or decision-maker"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search prospects by company, industry, or decision-maker"
            />
          </label>

          <select
            className="meeting-filter"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="Filter prospects"
          >
            <option value="all">All prospects</option>
            <option value="contacted">Contacted</option>
            <option value="positive">Positive replies</option>
            <option value="booking">Booking link sent</option>
            <option value="followup">Follow-ups due</option>
            <option value="booked" disabled>Meeting booked (unavailable)</option>
          </select>
        </div>

        <div className="meeting-results-label">
          Showing {validPage?list.total:"Unavailable"} matching prospect
          {visibleProspects.length === 1 ? "" : "s"}
        </div>

        <div className="meeting-prospect-list">
          {visibleProspects.length > 0 ? (
            visibleProspects.slice(0, 10).map((prospect) => {
              const action = prospect.nextAction;
              const booked = prospect.pipelineStage === "Meeting booked";
              const declined = prospect.pipelineStage === "Not interested";
              const intentLabel = prospect.intentLabel;
              const company = (
                prospect.company || "Unnamed company"
              ).trim();

              return (
                <article
                  className="meeting-prospect-row"
                  key={prospect.id}
                >
                  <div className="meeting-company-avatar">
                    {company.charAt(0).toUpperCase() || "C"}
                  </div>

                  <div className="meeting-prospect-main">
                    <div className="meeting-company-name">
                      {company}
                    </div>

                    <div className="meeting-prospect-meta">
                      {prospect.decisionMaker?.name ||
                        prospect.decisionMaker?.title ||
                        prospect.decisionMakerName ||
                        prospect.person ||
                        prospect.industry ||
                        "Decision-maker not specified"}
                    </div>

                    {(prospect.buyingSignal || prospect.signal) && (
                      <div className="meeting-prospect-signal">
                        <Zap size={13} />
                        <span>
                          {prospect.buyingSignal || prospect.signal}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="meeting-prospect-status">
                    <span
                      className={`meeting-status-pill ${getStageClass(
                        prospect.pipelineStage
                      )}`}
                    >
                      {prospect.pipelineStage}
                    </span>

                    {intentLabel && (
                      <span
                        className={`meeting-intent-label intent-${intentLabel.toLowerCase()}`}
                      >
                        Reply: {intentLabel}
                      </span>
                    )}
                  </div>

                  <div className="meeting-prospect-action">
                    {booked ? (
                      <span className="meeting-action-complete">
                        <CheckCircle2 size={15} />
                        Confirmed
                      </span>
                    ) : declined ? (
                      <span className="meeting-action-muted">
                        <XCircle size={15} />
                        Stopped
                      </span>
                     ) : !action.to ? (
                      <span className="meeting-action-muted">{action.label}</span>
                    ) : (
                      <Link
                        href={action.to}
                        className="meeting-row-action"
                      >
                        {action.label}
                        <ArrowRight size={15} />
                      </Link>
                    )}
                  </div>
                </article>
              );
            })
          ) : (
            list.isPending && readEnabled ? <WorkspaceSkeleton view="pipeline" part="results"/> : list.error || !validPage ? <StateMessage kind="unavailable" title="Prospect records unavailable"/> : <div className="meeting-empty-state">
              <Users size={30} />

              <strong>{list.data ? "No matching prospects" : "Prospect records unavailable"}</strong>

              <p>
                Try another search term or choose a different filter.
              </p>

              {(search || filter !== "all") && (
                <button
                  type="button"
                  className="meeting-reset-button"
                  onClick={() => {
                    setSearch("");
                    setFilter("all");
                  }}
                >
                  Clear search and filters
                </button>
              )}
            </div>
          )}
        </div>

        {visibleProspects.length > 10 && (
          <div className="meeting-list-footer">
            Showing the first 10 of {visibleProspects.length} matching
            prospects. Use search and filters to narrow the list.
          </div>
        )}
      </section>

      <section className="meeting-next-step">
        <div className="meeting-next-icon">
          <Target size={23} />
        </div>

        <div className="meeting-next-copy">
          <h2>The goal: a confirmed meeting</h2>
          <p>
            Find the right prospects, send relevant outreach, understand
            replies, and help interested people book. Once a meeting
            is confirmed, the startup takes over.
          </p>
        </div>

        <Link
          href="/outreach"
          className="meeting-primary-button meeting-next-button"
        >
          Continue outreach <ArrowRight size={17} />
        </Link>
      </section>
    </main>
  );
}
