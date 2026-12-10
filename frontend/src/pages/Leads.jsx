import {useFounderList,ListControls} from "../components/FounderList";
import {live} from "../context/FounderContext";
import { ArrowRight, BarChart3, Filter, Target } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import { PageHeader, Pill, StatCard } from "../components/UI";

export default function Leads() {
  const { prospects = [] } = usePrototype();
  const [range, setRange] = useState("All scores");

  const list=useFounderList("/leads",range==="All scores"?{}:{priority:range.split(" ")[0]});
  const summary=list.data?.summary;
  const getPriority = (p) => {
    if (p.score==null&&p.icpFitScore==null)return "Unscored";
    if (p.priority) return p.priority;
    const score = Number(p.score ?? p.icpFitScore ?? 0);
    if (score >= 90) return "Hot";
    if (score >= 70) return "High";
    if (score >= 50) return "Medium";
    return "Low";
  };

  const filtered = live ? list.rows : prospects.filter(p => {
    const score = Number(p.score ?? p.icpFitScore ?? 0);
    if(getPriority(p)==="Unscored")return range==="All scores"||range==="Unscored";
    return range === "All scores" ||
      (range === "Hot (90–100)" && score >= 90) ||
      (range === "High (70–89)" && score >= 70 && score < 90) ||
      (range === "Medium (50–69)" && score >= 50 && score < 70) ||
      (range === "Low (0–49)" && score < 50);
  });

  return <div>
    <PageHeader eyebrow="SCORED & RANKED" title="Leads" description="A prioritized view of prospect records with an explainable fit score and a visible workflow status." />
    <div className="stats-grid three-stats">
      <StatCard label="Hot (90–100)" value={summary?.hot ?? prospects.filter(p => (p.score ?? p.icpFitScore ?? 0) >= 90).length} note="Highest fit tier; verify evidence before outreach" icon={Target} />
      <StatCard label="High (70–89)" value={summary?.high ?? prospects.filter(p => { const s = p.score ?? p.icpFitScore ?? 0; return s >= 70 && s < 90; }).length} note="Review next" icon={BarChart3} tone="violet" />
      <StatCard label="Medium / Low" value={summary ? summary.medium+summary.low : prospects.filter(p => p.score!=null && p.score<70).length} note="Validate or deprioritize" icon={Filter} tone="orange" />
    </div>
    <div className="panel">
      <div className="panel-heading">
        <div>
          <h2>Priority queue</h2>
          <p>Score ranges reflect ICP fit.</p>
        </div>
        <select className="compact-select" value={range} onChange={e => setRange(e.target.value)}>
          <option>Unscored</option>
          <option>All scores</option>
          <option>Hot (90–100)</option>
          <option>High (70–89)</option>
          <option>Medium (50–69)</option>
          <option>Low (0–49)</option>
        </select>
      </div>
      <ListControls list={list}/><div className="lead-list">
        {filtered
          .sort((a,b) => (b.score ?? b.icpFitScore ?? 0) - (a.score ?? a.icpFitScore ?? 0))
          .map(p => {
            const priority = getPriority(p);
            const score = Number(p.score ?? p.icpFitScore ?? 0);
            const fitText = Array.isArray(p.fit) && p.fit.length > 0
              ? p.fit.slice(0, 2).join(". ") + "."
              : (p.whyNow || "Fit criteria pending review.");

            return (
              <div className="lead-row" key={p.id}>
                <div className={`lead-score ${score >= 90 ? "lead-score-hot" : score >= 70 ? "lead-score-high" : score >= 50 ? "lead-score-medium" : "lead-score-low"}`}>
                  <strong>{priority==="Unscored"?"—":score}</strong>
                  <span>FIT</span>
                </div>
                <div className="lead-main">
                  <div className="lead-title">
                    <strong>{p.company}</strong>
                    <Pill tone={(priority || "neutral").toLowerCase()}>{priority} priority</Pill>
                  </div>
                  <p>{fitText}</p>
                  <div className="lead-meta">
                    <span>{p.person || "Contact pending"} · {p.role || "Role unassigned"}</span>
                    <span>{p.industry || "General"}</span>
                    <span>{p.location || "Remote"}</span>
                  </div>
                </div>
                <div className="lead-right">
                  <Pill>{p.status || "Target"}</Pill>
                  <Link className="table-action" to={`/prospects/${p.id}`}>
                    <ArrowRight size={17} />
                  </Link>
                </div>
              </div>
            );
          })}
        {filtered.length === 0 && (
          <div style={{ padding: 32, textAlign: "center", color: "#64748b" }}>
            No leads found matching this score range.
          </div>
        )}
      </div>
    </div>
    <div className="info-strip">
      <Target size={18} />
      <p><strong>Scoring principle:</strong> the score should explain fit against the approved ICP. Timing signals should be shown separately, with provenance and confidence; ICP fit alone is not buying intent.</p>
    </div>
  </div>;
}
