import {reportWindow, reportAvailable, reportStats, reportValue} from "./reportView.js";
import {useFounderRead,RequestState,live} from "../context/FounderContext";

import { useMemo, useState, useRef } from "react";
import {
  ArrowDownToLine,
  CalendarDays,
  CheckCircle2,
  FileBarChart2,
  Target,
  Users,
  CalendarCheck,
  Sparkles,
} from "lucide-react";

import founderLogo from "../assets/founder-logo.png";
import { usePrototype } from "../context/PrototypeContext";
import { PageHeader, Pill } from "../components/UI";

import { SUBSCRIPTION_PLANS } from "../data/plans";

const contactedStages = [
  "contacted",
  "follow-up due",
  "interested",
  "meeting requested",
  "meeting booked",
];

const intentHas = (value, word) =>
  String(value || "").toLowerCase().includes(word);

const pct = (n, d) =>
  d ? `${Math.round((n / d) * 100)}%` : "—";

export default function Reports() {
  const {
    startup,
    icp,
    prospects = [],
    outreach = [],
    selectedPlan:mockPlan,
  } = usePrototype();

  const [reportType, setReportType] = useState("pilot");
  const [period, setPeriod] = useState("30");
  const request=useFounderRead("/reports?type="+reportType+"&period="+period);
  const selectedPlan=live ? request.data?.selectedPlan : mockPlan;
  const [isExporting, setIsExporting] = useState(false);
  const reportRef = useRef(null);
  const exportLock = useRef(false);
  const [exportError, setExportError] = useState("");
  const demo = import.meta.env.VITE_USE_MOCK === "true";

  /*
   * PROTOTYPE ELIGIBILITY
   *
   * These flags must eventually come from the backend.
   * Do not use frontend flags as the final billing security check.
   */
  const pilotReportReady = live ? reportAvailable(request.data, "pilot") : demo || startup?.trialCompleted === true;

  const completedBillingMonths = Number(
    startup?.completedBillingMonths || 0
  );

  const monthlyReportReady = live ? reportAvailable(request.data, "monthly") : demo || completedBillingMonths > 0;

  const reportReady =
    reportType === "pilot"
      ? pilotReportReady
      : monthlyReportReady;

  const mockStats = useMemo(() => {
    const contacted = prospects.filter((p) =>
      contactedStages.includes(
        String(p.status || "").toLowerCase()
      )
    );

    const replies = prospects.filter((p) =>
      ["positive", "neutral", "negative"].some((keyword) =>
        intentHas(p.intent, keyword)
      )
    );

    const positive = prospects.filter((p) =>
      intentHas(p.intent, "positive")
    );

    const neutral = prospects.filter((p) =>
      intentHas(p.intent, "neutral")
    );

    const negative = prospects.filter((p) =>
      intentHas(p.intent, "negative")
    );

    const booked = prospects.filter(
      (p) =>
        String(p.status || "").toLowerCase() ===
        "meeting booked"
    );

    const requested = prospects.filter((p) =>
      ["meeting requested", "meeting booked"].includes(
        String(p.status || "").toLowerCase()
      )
    );

    const qualified = prospects.filter(
      (p) => Number(p.score ?? p.icpFitScore ?? 0) >= 70
    );

    const drafts = outreach.filter((item) =>
      /needs review|draft/i.test(item.status || "")
    );

    const queued = outreach.filter((item) =>
      /queued|scheduled|approved/i.test(item.status || "")
    );

    return {
      total: prospects.length,
      qualified: qualified.length,
      decisionMakers: prospects.filter(
        (p) => p.person && p.role
      ).length,
      contacted: contacted.length,
      replies: replies.length,
      positive: positive.length,
      neutral: neutral.length,
      negative: negative.length,
      booked: booked.length,
      requested: requested.length,
      drafts: drafts.length,
      queued: queued.length,
    };
  }, [prospects, outreach]);

  const stats=live ? reportStats(request.data?.summary) : mockStats;
  const quota = live ? request.data?.quota : (reportType === "pilot" ? SUBSCRIPTION_PLANS.Trial : (SUBSCRIPTION_PLANS[selectedPlan] || SUBSCRIPTION_PLANS.Starter));

  const allowance = key => live
    ? (request.data?.usage?.[key] ?? '—') + ' / ' + (quota?.[key] ?? '—')
    : quota?.[key]?.toLocaleString() ?? '—';

  const typeTitle =
    reportType === "pilot"
      ? "15-Day Founder Pilot Report"
      : "Monthly Client Report";

  const window = reportWindow(request.data);
  const reportPeriod = live ? (window ? `${window.from} – ${window.to} (UTC)` : "Period unavailable") :
    reportType === "pilot" ? "Pilot period · First 15 days" : `Monthly reporting period · ${period} days`;

  const availabilityMessage = live && reportType==="monthly" ? request.data?.eligibility?.monthlyReason ?? "Verified completed paid cycle required." :
    reportType === "pilot"
      ? pilotReportReady
        ? "15-day pilot report is available."
        : "Available after a recorded, uncancelled 15-day pilot is complete."
      : monthlyReportReady
        ? "Monthly report is available."
        : "Available after your first paid billing month.";

// html2canvas 1.4 cannot parse modern CSS colors. Normalize only its cloned document.
function normalizeCaptureColors(doc) {
  const ctx = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas color conversion unavailable");
  ctx.canvas.width = ctx.canvas.height = 1;
  const cache = new Map();
  const modern = /(?:oklch|oklab|lch|lab|color|color-mix)\(/gi;
  function convert(value) {
    let result = "", cursor = 0;
    const matcher = new RegExp(modern.source, "gi");
    let match;
    while ((match = matcher.exec(value))) {
      let end = matcher.lastIndex, depth = 1;
      while (end < value.length && depth) {
        const c = value[end++];
        if (c === "(") depth++;
        if (c === ")") depth--;
      }
      if (depth) break;
      const token = value.slice(match.index, end);
      if (!cache.has(token)) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#000";
        ctx.fillStyle = token;
        ctx.fillRect(0, 0, 1, 1);
        const [r,g,b,a] = ctx.getImageData(0,0,1,1).data;
        cache.set(token, `rgba(${r}, ${g}, ${b}, ${a / 255})`);
      }
      result += value.slice(cursor, match.index) + cache.get(token);
      cursor = end;
      matcher.lastIndex = end;
    }
    return result + value.slice(cursor);
  }
  const win = doc.defaultView;
  const pseudoRules = [];
  const elements = [doc.documentElement, ...doc.querySelectorAll("body, body *")];
  for (const [index, el] of elements.entries()) {
    if (!el.style) continue;
    for (const pseudo of [null, "::before", "::after"]) {
      const style = win.getComputedStyle(el, pseudo);
      if (pseudo && (style.content === "none" || style.content === "normal")) continue;
      const changes = [];
      for (const prop of style) {
        if (prop.startsWith("--")) continue;
        const value = style.getPropertyValue(prop);
        if (/(?:oklch|oklab|lch|lab|color|color-mix)\(/i.test(value)) changes.push([prop, convert(value)]);
      }
      if (!pseudo) for (const [prop, value] of changes) el.style.setProperty(prop, value, "important");
      else if (changes.length) {
        el.setAttribute("data-pdf-color-id", String(index));
        pseudoRules.push(`[data-pdf-color-id="${index}"]${pseudo}{${changes.map(([p,v])=>`${p}:${v} !important`).join(";")}}`);
      }
    }
  }
  const sheet = doc.createElement("style");
  sheet.textContent = pseudoRules.join("\n");
  doc.head.appendChild(sheet);
}

  const exportReport = async () => {
    if (!reportReady || exportLock.current || !reportRef.current) return;
    exportLock.current = true;
    setIsExporting(true);
    setExportError("");
    const snapshot = reportRef.current.cloneNode(true);
    const filename = `BlueCode-OS-${reportType}-${live ? `${window.from}-${window.to}-` : reportType === "monthly" ? `${period}-days-` : ""}report.pdf`;
    let exportContainer;
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({unit:"mm",format:"a4",orientation:"portrait"});
      const { default: html2canvas } = await import("html2canvas");
      exportContainer = document.createElement("div");
      exportContainer.className = "report-pdf-export";
      exportContainer.setAttribute("aria-hidden", "true");
      exportContainer.appendChild(snapshot);
      // Correct the rasterized PDF header only; leave the live report untouched.
      const exportLogo = exportContainer.querySelector(".report-brand-logo");
      if (exportLogo) exportLogo.style.transform = "translateY(7px)";
      document.body.appendChild(exportContainer);
      await Promise.race([document.fonts?.ready || Promise.resolve(), new Promise(r=>setTimeout(r,2000))]);
      const blocks = [...exportContainer.firstElementChild.children];
      let y=8;
      for (const block of blocks) {
        const canvas=await html2canvas(block,{scale:2,useCORS:true,backgroundColor:"#ffffff",windowWidth:1100,logging:false,removeContainer:true,imageTimeout:5000,onclone:normalizeCaptureColors});
        if(!canvas.width||!canvas.height) throw Error("Empty report section");
        let w=194,h=canvas.height/canvas.width*w;
        if(h>281){w*=281/h;h=281;}
        if(y+h>289 && y>8){pdf.addPage();y=8;}
        pdf.addImage(canvas.toDataURL("image/jpeg",0.96),"JPEG",8,y,w,h);
        y+=h;
      }
      pdf.save(filename);
    } catch (error) {
      console.error("Report PDF export failed:", error);
      setExportError("The report could not be downloaded. Please try again.");
    } finally {
      exportContainer?.remove();
      exportLock.current = false;
      setIsExporting(false);
    }
  };

  return (
    <div className="reports-page">
      <PageHeader
        eyebrow="CLIENT REPORTING"
        title="Reports and Performance"
        description="Clear reporting on prospecting, outreach engagement, and progress toward qualified customer meetings."
        action={
          <button
            type="button"
            className="button button-primary reports-export"
            onClick={exportReport}
            disabled={!reportReady || isExporting}
            title={
              reportReady
                ? "Download this report as PDF"
                : "This report is not available yet"
            }
          >
            <ArrowDownToLine size={16} />
            {isExporting ? "Preparing PDF…" : reportReady ? "Download Report" : "Report Locked"}
          </button>
        }
      />

      {exportError && <p role="alert" className="file-error">{exportError}</p>}
      <div className="reports-notice no-print">
        <FileBarChart2 size={18} />

        <div>
          <strong>{live ? "Workspace report" : "Prototype report preview"}</strong>
          <p>
            {live ? "Figures come from your workspace records. Reports open when their eligibility conditions are met." : "This preview uses illustrative records."}
          </p>
        </div>

        <Pill tone="blue">{live ? "Workspace records" : "Demo data"}</Pill>
      </div>

      <div className="reports-controls no-print">
        <div
          className="reports-type-switch"
          role="group"
          aria-label="Report type"
        >
          <button
            type="button"
            className={reportType === "pilot" ? "selected" : ""}
            aria-pressed={reportType === "pilot"}
            onClick={() => setReportType("pilot")}
          >
            <Sparkles size={16} />
            Free 15-Day Pilot
          </button>

          <button
            type="button"
            className={reportType === "monthly" ? "selected" : ""}
            aria-pressed={reportType === "monthly"}
            onClick={() => setReportType("monthly")}
          >
            <CalendarDays size={16} />
            Monthly Client Report
          </button>
        </div>

        {!live && reportType === "monthly" && (
          <label className="reports-period">
            Period
            <select
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            >
              <option value="30">30 days</option>
              <option value="28">28 days</option>
              <option value="31">31 days</option>
            </select>
          </label>
        )}

        <div
          className={`reports-availability ${
            reportReady ? "is-available" : "is-locked"
          }`}
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            flexDirection: "row",
            flexWrap: "nowrap",
            gap: "6px",
            fontSize: "12px",
            lineHeight: "1.4",
          }}
        >
          <span
            className="reports-availability-icon"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              color: reportReady ? "#16A34A" : "inherit",
            }}
          >
            {reportReady ? (
              <CheckCircle2 size={14} />
            ) : (
              <CalendarDays size={14} />
            )}
          </span>

          <span
            style={{
              fontSize: "12px",
              lineHeight: "1.4",
            }}
          >
            {availabilityMessage}
          </span>
        </div>
      </div>

      <RequestState request={request}/>{(!live || (reportReady && request.data?.summary)) && <article className="report-document" ref={reportRef}>
        <header className="report-document-head">
          <div className="report-brand">
            <img
              src={founderLogo}
              alt="BlueCode-OS logo"
              className="report-brand-logo"
              style={{
                width: "54px",
                height: "45px",
                objectFit: "contain",
                flexShrink: 0,
                alignSelf: "center",
              }}
            />

            <div className="report-brand-copy">
              <strong>BlueCode-OS</strong>
              <span>AI Sales Copilot · Client report</span>
            </div>
          </div>

          <div className="report-document-badge">
            <Pill tone="blue">
              {reportType === "pilot"
                ? "FREE PILOT"
                : "MONTHLY PLAN"}
            </Pill>
          </div>

          <h2>{typeTitle}</h2>
          <p>{reportPeriod}</p>

          <div className="report-meta">
            <span>
              <Building2Fallback />
              <strong>{startup?.companyName || "Your startup"}</strong>
            </span>

            <span>
              Plan:{" "}
              <strong>
                {live ? quota?.name ?? "Unavailable" : reportType === "pilot"
                  ? "Growth Trial"
                  : selectedPlan || "Not specified"}
              </strong>
            </span>

            <span>
              ICP:{" "}
              <strong>
                {live ? "Historical profile unavailable" : icp?.name || icp?.title || "Saved target profile"}
              </strong>
            </span>
          </div>
        </header>

        <section className="report-section">
          <div className="report-section-title">
            <span>01</span>
            <div>
              <h3>Executive Summary</h3>
              <p>
                Activity and progress toward arranging qualified
                customer meetings.
              </p>
            </div>
          </div>

          <div className="report-kpis">
            <div>
              <span>Prospects recorded</span>
              <strong>{reportValue(stats.total)}</strong>
              <small>{live ? "Discovered in report period" : "Illustrative records"}</small>
            </div>

            <div>
              <span>Qualified prospects</span>
              <strong>{reportValue(stats.qualified)}</strong>
              <small>{live ? "Recorded qualification" : "ICP score ≥ 70"}</small>
            </div>

            <div>
              <span>Replies classified</span>
              <strong>{reportValue(stats.replies)}</strong>
              <small>Recorded intent labels</small>
            </div>

            <div>
              <span>Meetings booked</span>
              <strong>{stats.booked??"Unavailable"}</strong>
              <small>{live ? "Meeting integration unavailable" : "Recorded pipeline stage"}</small>
            </div>
          </div>

          <p className="report-summary-copy">
            The workflow is designed to identify relevant companies,
            surface decision-makers, support founder-approved outreach,
            interpret replies, and recommend the next action most likely
            to move a prospect toward a meeting.
          </p>
        </section>

        <section className="report-section">
          <div className="report-section-title">
            <span>02</span>
            <div>
              <h3>ICP & Targeting Performance</h3>
              <p>
                How closely discovered prospects match the agreed
                target profile.
              </p>
            </div>
          </div>

          <div className="report-detail-grid">
            <div className="report-detail-card">
              <span>ICP fit rate</span>
              <strong>{live?(stats.fitRate==null?'Unavailable':stats.fitRate+'%'):pct(stats.qualified,stats.total)}</strong>
              <small>
                {live ? "Historical fit evidence" : "Prospects scoring 70+ / all recorded prospects"}
              </small>
            </div>

            <div className="report-detail-card">
              <span>Target profile</span>
              <strong>
                {live ? "Historical profile unavailable" : icp?.name || icp?.title || "Saved ICP"}
              </strong>
              <small>
                Review industry, geography, company size and roles
                in ICP Builder.
              </small>
            </div>

            <div className="report-detail-card">
              <span>Best next improvement</span>
              <strong>Validate fit signals</strong>
              <small>
                Prioritise evidence-backed matches; do not infer
                urgency when signals are unavailable.
              </small>
            </div>
          </div>
        </section>

        <section className="report-section report-intelligence-section">
          <div className="report-section-title">
            <span>03</span>
            <div>
              <h3>Prospect & Decision-Maker Intelligence</h3>
              <p>
                Account discovery, relevant contacts and evidence
                for outreach timing.
              </p>
            </div>
          </div>

          <div className="report-metric-list">
            <div>
              <span>
                <Users size={16} />
                Companies researched
              </span>
              <strong>{reportValue(stats.total)}</strong>
            </div>

            <div>
              <span>
                <Target size={16} />
                Qualified prospects
              </span>
              <strong>{reportValue(stats.qualified)}</strong>
            </div>

            <div>
              <span>
                <Users size={16} />
                Records with a decision-maker and role
              </span>
              <strong>{reportValue(stats.decisionMakers)}</strong>
            </div>
          </div>

          <div className="report-tip">
            <Sparkles size={16} />
            <p>
              <strong>Why Now?</strong> Use only verified triggers
              or buying signals with a clear source and date. If
              evidence is unavailable, report it as unavailable
              rather than inventing a reason to contact.
            </p>
          </div>
        </section>

        <section className="report-section">
          <div className="report-section-title">
            <span>04</span>
            <div>
              <h3>Outreach & Reply Performance</h3>
              <p>
                Separate prepared drafts from actual sends and
                verified replies.
              </p>
            </div>
          </div>

          <div className="report-detail-grid">
            <div className="report-detail-card">
              <span>Companies with generated drafts</span>
              <strong>{reportValue(stats.drafts)}</strong>
              <small>Drafts are not counted as sent</small>
            </div>

            <div className="report-detail-card">
              <span>Email reservations</span>
              <strong>{reportValue(stats.queued)}</strong>
              <small>
                Not evidence of a real email send
              </small>
            </div>

            <div className="report-detail-card">
              <span>Replies classified</span>
              <strong>{reportValue(stats.replies)}</strong>
              <small>{live ? "Recorded reply classifications" : "Demo intent labels only"}</small>
            </div>
          </div>

          <div className="report-intent-grid">
            <div>
              <span className="intent-dot positive" />
              Positive <strong>{reportValue(stats.positive)}</strong>
            </div>

            <div>
              <span className="intent-dot neutral" />
              Neutral <strong>{reportValue(stats.neutral)}</strong>
            </div>

            <div>
              <span className="intent-dot negative" />
              Negative <strong>{reportValue(stats.negative)}</strong>
            </div>
          </div>

          <p className="report-small-note">
            {live&&<>Gmail accepted {reportValue(stats.submitted)} messages including initial outreach to {reportValue(stats.contacted)} companies. {reportValue(stats.opened)} messages registered pixel loads and {reportValue(stats.clicked)} registered link requests. These may be automated. </>}
            Email delivery, bounce rate, reply rate and positive
            reply rate should be calculated only from verified
            provider events. Submission alone does not verify delivery.
          </p>
        </section>

        <section className="report-section">
          <div className="report-section-title">
            <span>05</span>
            <div>
              <h3>Meeting Metrix</h3>
              <p>
                The primary outcome is helping clients arrange
                customer meetings.
              </p>
            </div>
          </div>

          <div className="report-meeting-grid">
            <div>
              <CalendarDays size={19} />
              <span>Meeting requested</span>
              <strong>{stats.requested??"Unavailable"}</strong>
            </div>

            <div>
              <CalendarCheck size={19} />
              <span>Meeting booked</span>
              <strong>{stats.booked??"Unavailable"}</strong>
            </div>

            <div>
              <CheckCircle2 size={19} />
              <span>Meeting attended</span>
              <strong>Not tracked</strong>
            </div>
          </div>

          <p className="report-small-note">
            Meeting requests and bookings must be confirmed through
            actual workflow/calendar records in production. Attendance
            is not tracked until a reliable source is connected.
          </p>
        </section>

        <section className="report-section">
          <div className="report-section-title">
            <span>06</span>
            <div>
              <h3>Recommendations & Next Steps</h3>
              <p>
                Practical actions to improve the chances of arranging
                a qualified meeting.
              </p>
            </div>
          </div>

          <ol className="report-next-steps">
            <li>
              <strong>Prioritise high-fit prospects.</strong>
              <span>
                Start with qualified accounts and confirm
                decision-maker relevance before outreach.
              </span>
            </li>

            <li>
              <strong>Personalise and review each message.</strong>
              <span>
                Use verified context and founder approval before
                any email is sent.
              </span>
            </li>

            <li>
              <strong>Follow up based on reply intent.</strong>
              <span>
                Respond appropriately to positive and neutral
                replies; respect negative replies and opt-outs.
              </span>
            </li>

            <li>
              <strong>Make booking friction low.</strong>
              <span>
                Include the client's configured booking link
                when relevant and track confirmed bookings.
              </span>
            </li>
          </ol>
        </section>

        <section className="report-section report-usage-section">
          <div className="report-section-title">
            <span>07</span>
            <div>
              <h3>Usage & Plan Allowances</h3>
              <p>
                Customer-facing allowance usage only. Internal
                AI/API cost caps are intentionally excluded.
              </p>
            </div>
          </div>

          <div className="report-usage-grid">
            <div>
              <span>Plan</span>
              <strong>
                {live ? quota?.name ?? "Unavailable" : reportType === "pilot"
                  ? "Growth Trial"
                  : selectedPlan || "Not specified"}
              </strong>
            </div>

            <div>
              <span>Team members allowed</span>
              <strong>{allowance('users')}</strong>
            </div>

            <div>
              <span>Prospect research allowance</span>
              <strong>{allowance('prospects')}</strong>
            </div>

            <div>
              <span>Qualified lead allowance</span>
              <strong>{allowance('qualifiedLeads')}</strong>
            </div>

            <div>
              <span>Decision-maker search allowance</span>
              <strong>{allowance('decisionMakers')}</strong>
            </div>

            <div>
              <span>Initial email allowance</span>
              <strong>{allowance('initialEmails')}</strong>
            </div>

            <div>
              <span>First follow-up allowance</span>
              <strong>{allowance('firstFollowUps')}</strong>
            </div>

            <div>
              <span>Second follow-up allowance</span>
              <strong>{allowance('secondFollowUps')}</strong>
              {live&&<p>Total emails including replies · {allowance('emails')}</p>}
            </div>
          </div>

          <p className="report-small-note">
            {live ? "Used / plan allowance. Team size is current. Research, qualified leads and contact searches count charged items in cycles starting in this report period. Email counts include confirmed submissions reserved in the period." : "Illustrative plan allowances."}
          </p>
        </section>
      </article>}
    </div>
  );
}

function Building2Fallback() {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-block",
        width: 7,
        height: 7,
        borderRadius: 2,
        background: "currentColor",
        marginRight: 5,
      }}
    />
  );
}
