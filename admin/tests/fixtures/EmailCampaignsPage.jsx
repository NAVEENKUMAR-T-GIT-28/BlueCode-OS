import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  Mail,
  PauseCircle,
  PlayCircle,
  Send,
  ShieldCheck,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { adminApi, downloadCsv } from "./api-service.js";
import { filterSearchRecords } from "../../src/utils/search.js";

const CAMPAIGN_STATES = [
  "Awaiting Approval",
  "Scheduled",
  "Active",
  "Paused",
  "Completed",
  "Failed",
];

function numberFormat(value) {
  return new Intl.NumberFormat("en-US").format(Number(value || 0));
}

function StatusPill({ children }) {
  const tone = String(children).toLowerCase().replaceAll(" ", "-").replaceAll("·", "");
  return <span className={`admin-status status-${tone}`}>{children}</span>;
}

function CampaignTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="admin-chart-tooltip">
      <strong>{label}</strong>
      {payload.map((entry) => (
        <span key={entry.dataKey}>
          {entry.name}: {numberFormat(entry.value)}
        </span>
      ))}
    </div>
  );
}

export function EmailCampaignsPage({ common, onAuditAction }) {
  const planLimits = useMemo(() => adminApi.listEmailPlanLimits(), []);
  const baseCampaigns = useMemo(() => adminApi.listEmailCampaigns(), []);
  const dataMode = adminApi.getDataSourceMode();

  const [campaignOverrides, setCampaignOverrides] = useState({});
  const [planFilter, setPlanFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [inlineSearch, setInlineSearch] = useState("");
  const [sortBy, setSortBy] = useState("");
  const [sortDirection, setSortDirection] = useState("asc");
  const [page, setPage] = useState(1);
  const [selectedCampaignId, setSelectedCampaignId] = useState(null);

  // Detail-view states
  const [batchStatusFilter, setBatchStatusFilter] = useState("All");
  const [confirmControl, setConfirmControl] = useState(null); // "pause" | "resume" | null
  const [controlReason, setControlReason] = useState("");
  const [isUpdatingControl, setIsUpdatingControl] = useState(false);
  const [controlNotice, setControlNotice] = useState("");

  const campaigns = useMemo(
    () =>
      baseCampaigns.map((cmp) => {
        const override = campaignOverrides[cmp.id];
        return override ? { ...cmp, ...override } : cmp;
      }),
    [baseCampaigns, campaignOverrides],
  );

  const combinedSearch = [common?.search, inlineSearch].filter(Boolean).join(" ").trim();

  const filteredCampaigns = useMemo(() => {
    const filtered = filterSearchRecords(
      campaigns,
      combinedSearch,
      (row) => [
        row.startup,
        row.startupId,
        row.founder,
        row.campaignName,
        row.plan,
        row.billingCycle,
        row.status,
      ],
      (row) =>
        (planFilter === "All" || row.plan === planFilter) &&
        (statusFilter === "All statuses" || row.status === statusFilter),
    );

    if (!sortBy) return filtered;
    return [...filtered].sort((a, b) => {
      const first = a[sortBy] ?? "";
      const second = b[sortBy] ?? "";
      const cmp =
        typeof first === "number" && typeof second === "number"
          ? first - second
          : String(first).localeCompare(String(second), undefined, { numeric: true, sensitivity: "base" });
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [campaigns, combinedSearch, planFilter, statusFilter, sortBy, sortDirection]);

  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(filteredCampaigns.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paginatedCampaigns = filteredCampaigns.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) || null,
    [campaigns, selectedCampaignId],
  );

  const totals = useMemo(() => {
    return campaigns.reduce(
      (acc, c) => {
        acc.drafts += c.stats.drafts;
        acc.approved += c.stats.approved;
        acc.sent += c.stats.sent;
        acc.delivered += c.stats.delivered;
        acc.bounced += c.stats.bounced;
        acc.replies += c.stats.replies;
        acc.complaints += c.stats.complaints;
        acc.unsubscribes += c.stats.unsubscribes;
        acc.active += c.status === "Active" ? 1 : 0;
        acc.awaiting += c.status === "Awaiting Approval" ? 1 : 0;
        return acc;
      },
      {
        drafts: 0,
        approved: 0,
        sent: 0,
        delivered: 0,
        bounced: 0,
        replies: 0,
        complaints: 0,
        unsubscribes: 0,
        active: 0,
        awaiting: 0,
      },
    );
  }, [campaigns]);

  const toggleSort = (key) => {
    if (sortBy === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDirection("asc");
    }
    setPage(1);
  };

  const handleExportOverview = () => {
    downloadCsv(
      filteredCampaigns.map((r) => ({
        "Campaign ID": r.id,
        "Campaign Name": r.campaignName,
        Startup: r.startup,
        "Startup ID": r.startupId,
        Founder: r.founder,
        Plan: r.plan,
        "Billing Cycle": r.billingCycle,
        "Billing Period": r.billingPeriodLabel,
        Status: r.status,
        "Sample Approvals": `${r.approvedSamples}/${r.requiredApprovals}`,
        "Settings Approved": r.campaignSettingsApproved ? "Yes" : "No",
        "Total Allowance": r.totalAllowance,
        "Used Credits": r.usedCredits,
        "Remaining Credits": r.remainingCredits,
        "Drafts Generated": r.stats.drafts,
        "Initial Sent": r.stats.initialSent,
        "Follow-up 1 Sent": r.stats.followUp1Sent,
        "Follow-up 2 Sent": r.stats.followUp2Sent,
        Delivered: r.stats.delivered,
        Bounced: r.stats.bounced,
        Complaints: r.stats.complaints,
        Unsubscribes: r.stats.unsubscribes,
        Replies: r.stats.replies,
      })),
      "bluecode-email-campaign-monitoring.csv",
    );
    if (typeof onAuditAction === "function") {
      onAuditAction(
        `Exported ${filteredCampaigns.length} email campaign monitoring rows`,
        "Email Campaigns",
        "Info",
      );
    }
  };

  const handleExportCampaignDetail = (campaign) => {
    downloadCsv(
      campaign.batches.map((b) => ({
        "Campaign ID": campaign.id,
        Startup: campaign.startup,
        "Batch ID": b.id,
        Stage: b.stage,
        "Batch Size": b.batchSize,
        "Scheduled At": b.scheduledAt,
        Completed: b.completedCount,
        Pending: b.pendingCount,
        Failed: b.failedCount,
        "Next Batch": b.nextBatchAt,
        Status: b.status,
        "Failure Reason": b.failureReason || "None",
      })),
      `bluecode-campaign-batches-${campaign.id}.csv`,
    );
    if (typeof onAuditAction === "function") {
      onAuditAction(
        `Exported batch log for ${campaign.startup} (${campaign.id})`,
        "Email Campaigns",
        "Info",
      );
    }
  };

  const handleConfirmLifecycleChange = async () => {
    if (!selectedCampaign || !confirmControl) return;
    setIsUpdatingControl(true);
    setControlNotice("");
    const reasonText = controlReason.trim();
    try {
      const response =
        confirmControl === "pause"
          ? await adminApi.pauseEmailCampaign(selectedCampaign.id, reasonText)
          : await adminApi.resumeEmailCampaign(selectedCampaign.id, reasonText);

      const nextStatus = response.status || (confirmControl === "pause" ? "Paused" : "Active");
      setCampaignOverrides((prev) => ({
        ...prev,
        [selectedCampaign.id]: {
          status: nextStatus,
          statusReason: reasonText || (nextStatus === "Paused" ? "Paused by Founder Admin" : null),
          lastUpdatedAt: "Just now",
          nextBatchAt:
            nextStatus === "Paused"
              ? "Paused (resume required)"
              : selectedCampaign.batches.find((b) => b.pendingCount > 0)?.scheduledAt || "Next scheduled slot",
        },
      }));

      setControlNotice(
        response.persistedToBackend
          ? `Campaign ${nextStatus.toLowerCase()} via backend API.`
          : `Demo preview updated: campaign marked as ${nextStatus}. Live execution requires backend campaign control API.`,
      );

      if (typeof onAuditAction === "function") {
        onAuditAction(
          `${nextStatus === "Paused" ? "Paused" : "Resumed"} campaign ${selectedCampaign.campaignName} (${selectedCampaign.startup})${reasonText ? ` · ${reasonText}` : ""}`,
          "Email Campaigns",
          nextStatus === "Paused" ? "Notice" : "Info",
        );
      }
    } finally {
      setIsUpdatingControl(false);
      setConfirmControl(null);
      setControlReason("");
    }
  };

  if (selectedCampaign) {
    const canPause = selectedCampaign.status === "Active" || selectedCampaign.status === "Scheduled";
    const canResume = selectedCampaign.status === "Paused";
    const filteredBatches = selectedCampaign.batches.filter(
      (b) => batchStatusFilter === "All" || b.status === batchStatusFilter,
    );
    const stageChartData = [
      { stage: "Drafts", count: selectedCampaign.stats.drafts },
      { stage: "Initial", count: selectedCampaign.stats.initialSent },
      { stage: "Follow-up 1", count: selectedCampaign.stats.followUp1Sent },
      { stage: "Follow-up 2", count: selectedCampaign.stats.followUp2Sent },
      { stage: "Delivered", count: selectedCampaign.stats.delivered },
      { stage: "Replies", count: selectedCampaign.stats.replies },
    ];

    return (
      <>
        <div className="admin-profile-topbar">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedCampaignId(null);
              setConfirmControl(null);
              setControlNotice("");
              setBatchStatusFilter("All");
            }}
          >
            <ArrowLeft aria-hidden="true" /> Back to Email Campaigns
          </Button>
          <div className="admin-heading-action">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExportCampaignDetail(selectedCampaign)}
              disabled={!selectedCampaign.batches.length}
            >
              <Download aria-hidden="true" /> Export batches CSV
            </Button>
          </div>
        </div>

        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div className="admin-company-cell">
              <span className="admin-company-mark">{selectedCampaign.startup.slice(0, 1)}</span>
              <span>
                <h2 style={{ margin: 0 }}>
                  {selectedCampaign.startup} · {selectedCampaign.campaignName}
                </h2>
                <p style={{ margin: "4px 0 0" }}>
                  Campaign <code>{selectedCampaign.id}</code> · Startup <code>{selectedCampaign.startupId}</code> · Founder{" "}
                  <strong>{selectedCampaign.founder}</strong> · Updated {selectedCampaign.lastUpdatedAt}
                </p>
              </span>
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              <span className="admin-demo-badge">{dataMode === "live" ? "LIVE API" : "DEMO DATA"}</span>
              <StatusPill>{selectedCampaign.status}</StatusPill>
            </div>
          </div>

          <div className="admin-lifecycle-strip" aria-label="Campaign lifecycle states">
            {CAMPAIGN_STATES.map((state) => (
              <span
                key={state}
                className={`admin-lifecycle-step ${selectedCampaign.status === state ? "is-current" : ""}`}
              >
                {selectedCampaign.status === state ? <CheckCircle2 aria-hidden="true" /> : null}
                <span>{state}</span>
              </span>
            ))}
          </div>

          {selectedCampaign.statusReason ? (
            <div className="admin-inline-alert" role="status">
              <AlertTriangle aria-hidden="true" />
              <span>{selectedCampaign.statusReason}</span>
            </div>
          ) : null}

          {controlNotice ? (
            <div className="admin-inline-alert is-info" role="status">
              <CheckCircle2 aria-hidden="true" />
              <span>{controlNotice}</span>
            </div>
          ) : null}

          <div className="admin-metric-grid" style={{ marginTop: 16 }}>
            <article className="admin-metric">
              <div className="admin-metric-icon"><Check aria-hidden="true" /></div>
              <div className="admin-metric-copy">
                <p>Sample approvals</p>
                <strong>
                  {selectedCampaign.approvedSamples} / {selectedCampaign.requiredApprovals}
                </strong>
                <span>
                  {selectedCampaign.pendingSamples > 0
                    ? `${selectedCampaign.pendingSamples} pending founder review`
                    : "All required samples approved"}
                </span>
              </div>
            </article>
            <article className="admin-metric">
              <div className="admin-metric-icon tone-teal"><Send aria-hidden="true" /></div>
              <div className="admin-metric-copy">
                <p>Credit allowance</p>
                <strong>
                  {numberFormat(selectedCampaign.usedCredits)} / {numberFormat(selectedCampaign.totalAllowance)}
                </strong>
                <span>{numberFormat(selectedCampaign.remainingCredits)} credits remaining ({selectedCampaign.utilizationPct}%)</span>
              </div>
            </article>
            <article className="admin-metric">
              <div className="admin-metric-icon tone-green"><Mail aria-hidden="true" /></div>
              <div className="admin-metric-copy">
                <p>SES delivery rate</p>
                <strong>{selectedCampaign.stats.deliveryRate}%</strong>
                <span>
                  {numberFormat(selectedCampaign.stats.delivered)} delivered · {numberFormat(selectedCampaign.stats.bounced)} bounced
                </span>
              </div>
            </article>
            <article className="admin-metric">
              <div className="admin-metric-icon tone-amber"><Activity aria-hidden="true" /></div>
              <div className="admin-metric-copy">
                <p>Replies & opt-outs</p>
                <strong>{numberFormat(selectedCampaign.stats.replies)}</strong>
                <span>
                  {selectedCampaign.stats.replyRate}% reply rate · {selectedCampaign.stats.complaints} complaints ·{" "}
                  {selectedCampaign.stats.unsubscribes} unsubscribes
                </span>
              </div>
            </article>
          </div>
        </section>

        {confirmControl ? (
          <section className="admin-confirm-card" role="alertdialog" aria-label="Confirm campaign control">
            <div>
              <strong>
                {confirmControl === "pause"
                  ? `Pause campaign "${selectedCampaign.campaignName}" for ${selectedCampaign.startup}?`
                  : `Resume campaign "${selectedCampaign.campaignName}" for ${selectedCampaign.startup}?`}
              </strong>
              <p>
                {dataMode === "live"
                  ? "This action sends a permission-checked control request to the backend campaign service."
                  : "In standalone demo mode, this updates local preview state and logs an administrative audit event."}
              </p>
              <input
                type="text"
                className="admin-confirm-input"
                placeholder="Optional audit note (e.g. Bounce rate check, customer request)"
                value={controlReason}
                onChange={(e) => setControlReason(e.target.value)}
              />
            </div>
            <div className="admin-confirm-buttons">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setConfirmControl(null);
                  setControlReason("");
                }}
              >
                Cancel
              </Button>
              <Button
                variant={confirmControl === "pause" ? "destructive" : "default"}
                size="sm"
                disabled={isUpdatingControl}
                onClick={handleConfirmLifecycleChange}
              >
                {confirmControl === "pause" ? "Confirm Pause" : "Confirm Resume"}
              </Button>
            </div>
          </section>
        ) : null}

        <div className="admin-content-grid overview-grid">
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Outreach & SES telemetry</h2>
                <p>Aggregate stage breakdown (prospect identities and message bodies are never exposed).</p>
              </div>
              <span className="admin-scope-badge scope-individual">AGGREGATE ONLY</span>
            </div>
            <div className="admin-chart" aria-label="Campaign stage breakdown chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stageChartData} layout="vertical" margin={{ top: 0, right: 16, left: 10, bottom: 0 }}>
                  <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 12 }} />
                  <YAxis dataKey="stage" type="category" width={92} axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 12 }} />
                  <Tooltip content={<CampaignTooltip />} />
                  <Bar dataKey="count" name="Emails" fill="var(--chart-1)" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="admin-profile-kv" style={{ marginTop: 12 }}>
              <div><span>Initial emails sent</span><strong>{numberFormat(selectedCampaign.stats.initialSent)}</strong></div>
              <div><span>Follow-up 1 sent</span><strong>{numberFormat(selectedCampaign.stats.followUp1Sent)}</strong></div>
              <div><span>Follow-up 2 sent</span><strong>{numberFormat(selectedCampaign.stats.followUp2Sent)}</strong></div>
              <div><span>Bounce rate</span><strong>{selectedCampaign.stats.bounceRate}% ({selectedCampaign.stats.bounced})</strong></div>
            </div>
          </section>

          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Readiness, plan & controls</h2>
                <p>{selectedCampaign.plan} plan entitlements and lifecycle controls.</p>
              </div>
              <StatusPill>{selectedCampaign.status}</StatusPill>
            </div>
            <div className="admin-profile-kv">
              <div><span>Billing cycle</span><strong>{selectedCampaign.billingCycle}</strong></div>
              <div><span>Billing window</span><strong>{selectedCampaign.billingPeriodLabel}</strong></div>
              <div>
                <span>Campaign settings approval</span>
                <strong>
                  {selectedCampaign.campaignSettingsApproved
                    ? `Approved (${selectedCampaign.settingsApprovedAt || "Verified"})`
                    : "Pending founder approval"}
                </strong>
              </div>
              <div><span>Next scheduled batch</span><strong>{selectedCampaign.nextBatchAt}</strong></div>
              <div><span>Prospect / qualified limit</span><strong>{selectedCampaign.limits.prospects} / {selectedCampaign.limits.qualified}</strong></div>
              <div><span>Initial / FU1 / FU2 limits</span><strong>{selectedCampaign.limits.initial} / {selectedCampaign.limits.followUp1} / {selectedCampaign.limits.followUp2}</strong></div>
            </div>

            <div className="admin-progress-block" style={{ marginTop: 16 }}>
              <div className="admin-progress-head">
                <span>Monthly allowance utilization</span>
                <strong>{selectedCampaign.utilizationPct}%</strong>
              </div>
              <div className="admin-progress-track" aria-hidden="true">
                <div className="admin-progress-fill" style={{ width: `${selectedCampaign.utilizationPct}%` }} />
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 18 }}>
              <Button
                variant="destructive"
                size="sm"
                disabled={!canPause}
                onClick={() => setConfirmControl("pause")}
                title={canPause ? "Pause active or scheduled campaign" : `Cannot pause campaign in ${selectedCampaign.status} state`}
              >
                <PauseCircle aria-hidden="true" /> Pause campaign
              </Button>
              <Button
                variant="default"
                size="sm"
                disabled={!canResume}
                onClick={() => setConfirmControl("resume")}
                title={canResume ? "Resume paused campaign" : "Only paused campaigns can be resumed"}
              >
                <PlayCircle aria-hidden="true" /> Resume campaign
              </Button>
              <span className="admin-metric-detail">
                {dataMode === "live"
                  ? "Connected to backend campaign control endpoints."
                  : "Demo preview controls · Backend permission check required in production."}
              </span>
            </div>
          </section>
        </div>

        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Batch execution queue & history ({filteredBatches.length})</h2>
              <p>Backend-defined batch sizes, schedules, outcomes, and failure diagnostics.</p>
            </div>
            <label className="admin-filter-label">
              <span>Batch status</span>
              <span className="admin-select-wrap">
                <select
                  aria-label="Filter batches by status"
                  value={batchStatusFilter}
                  onChange={(e) => setBatchStatusFilter(e.target.value)}
                >
                  <option value="All">All batches</option>
                  {CAMPAIGN_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
            </label>
          </div>
          <div className="admin-table-frame">
            <div className="admin-table-scroll">
              <table className="admin-data-table">
                <thead>
                  <tr>
                    <th>Batch ID</th>
                    <th>Stage</th>
                    <th>Batch size</th>
                    <th>Scheduled time</th>
                    <th>Completed</th>
                    <th>Pending</th>
                    <th>Failed</th>
                    <th>Next batch</th>
                    <th>Status</th>
                    <th>Failure reason</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.length ? (
                    filteredBatches.map((batch) => (
                      <tr key={batch.id}>
                        <td><code>{batch.id}</code></td>
                        <td><strong>{batch.stage}</strong></td>
                        <td>{numberFormat(batch.batchSize)}</td>
                        <td>{batch.scheduledAt}</td>
                        <td>{numberFormat(batch.completedCount)}</td>
                        <td>{numberFormat(batch.pendingCount)}</td>
                        <td>{numberFormat(batch.failedCount)}</td>
                        <td>{batch.nextBatchAt}</td>
                        <td><StatusPill>{batch.status}</StatusPill></td>
                        <td>{batch.failureReason || <span className="admin-table-count">—</span>}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={10} className="admin-empty-cell">No batch records match the selected status.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">OUTREACH OPERATIONS</p>
          <h1>Email campaigns & batch monitoring</h1>
          <p className="admin-page-description">
            Monitor founder sample approvals, subscription email allowances, batch schedules, and Amazon SES delivery telemetry without exposing recipient identities or message text.
          </p>
        </div>
        <div className="admin-heading-action">
          <Button variant="outline" onClick={handleExportOverview} disabled={!filteredCampaigns.length}>
            <Download aria-hidden="true" /> Export overview
          </Button>
        </div>
      </div>

      <div className="admin-demo-banner" style={{ marginBottom: 4 }}>
        <span className="admin-demo-indicator" />
        <p>
          <strong>{dataMode === "live" ? "LIVE CAMPAIGN TELEMETRY" : "DEMO DATA – CAMPAIGN MONITORING PREVIEW"}</strong>
          <span>
            {dataMode === "live"
              ? "Connected to backend email campaign and SES telemetry endpoints."
              : "Campaign quotas, sample approvals, batch schedules, and SES outcomes below use illustrative demo data mapped via api-mappers.js. No live SES emails are dispatched."}
          </span>
        </p>
        <span className="admin-demo-badge">{dataMode === "live" ? "LIVE API" : "DEMO DATA"}</span>
      </div>

      <div className="admin-metric-grid">
        <article className="admin-metric">
          <div className="admin-metric-icon"><Mail aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Drafts generated</p>
            <strong>{numberFormat(totals.drafts)}</strong>
            <span>{numberFormat(totals.approved)} founder-approved drafts</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-green"><Check aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Active campaigns</p>
            <strong>{totals.active} / {campaigns.length}</strong>
            <span>{totals.awaiting} awaiting sample approval</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-teal"><ArrowUpRight aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Total emails sent</p>
            <strong>{numberFormat(totals.sent)}</strong>
            <span>{numberFormat(totals.delivered)} delivered via SES</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-amber"><Activity aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Replies / bounces</p>
            <strong>{numberFormat(totals.replies)} / {numberFormat(totals.bounced)}</strong>
            <span>{totals.complaints} complaints · {totals.unsubscribes} unsubscribes</span>
          </div>
        </article>
      </div>

      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <h2>Subscription email allowance</h2>
            <p>Starter, Growth, and Pro plan limits mapped from the allowance contract.</p>
          </div>
          <span className="admin-demo-badge">PLAN LIMITS</span>
        </div>
        <div className="admin-table-frame">
          <div className="admin-table-scroll">
            <table className="admin-data-table">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Prospects</th>
                  <th>Qualified leads</th>
                  <th>Initial emails</th>
                  <th>Founder sample approvals</th>
                  <th>Automated initial</th>
                  <th>Follow-up 1</th>
                  <th>Follow-up 2</th>
                  <th>Total allowance</th>
                </tr>
              </thead>
              <tbody>
                {Object.values(planLimits).map((l) => (
                  <tr key={l.plan}>
                    <td><strong>{l.plan}</strong></td>
                    <td>{numberFormat(l.prospects)}</td>
                    <td>{numberFormat(l.qualified)}</td>
                    <td>{numberFormat(l.initial)}</td>
                    <td>{numberFormat(l.approvals)}</td>
                    <td>{numberFormat(l.automatedInitial)}</td>
                    <td>{numberFormat(l.followUp1)}</td>
                    <td>{numberFormat(l.followUp2)}</td>
                    <td><strong>{numberFormat(l.total)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <h2>Startup campaign directory</h2>
            <p>Click View campaign to inspect sample approvals, SES delivery rates, batch execution queues, and pause/resume controls.</p>
          </div>
          <span className="admin-table-count">{filteredCampaigns.length} campaigns shown</span>
        </div>

        <div className="admin-table-tools">
          <div className="admin-filter-group" style={{ flex: 1 }}>
            <input
              type="search"
              aria-label="Filter campaigns by startup, founder or ID"
              className="admin-select"
              placeholder="Search campaign, startup, founder or ID"
              value={inlineSearch}
              onChange={(e) => {
                setInlineSearch(e.target.value);
                setPage(1);
              }}
              style={{ flex: "1 1 240px", maxWidth: 320 }}
            />
            <label className="admin-filter-label">
              <span>Plan</span>
              <span className="admin-select-wrap">
                <select
                  aria-label="Filter campaigns by plan"
                  value={planFilter}
                  onChange={(e) => {
                    setPlanFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">All plans</option>
                  <option value="Starter">Starter</option>
                  <option value="Growth">Growth</option>
                  <option value="Pro">Pro</option>
                  <option value="Trial">Trial</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
            </label>
            <label className="admin-filter-label">
              <span>Status</span>
              <span className="admin-select-wrap">
                <select
                  aria-label="Filter campaigns by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All statuses">All statuses</option>
                  {CAMPAIGN_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
            </label>
            {inlineSearch || planFilter !== "All" || statusFilter !== "All statuses" ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setInlineSearch("");
                  setPlanFilter("All");
                  setStatusFilter("All statuses");
                  setPage(1);
                }}
              >
                Reset filters
              </Button>
            ) : null}
          </div>
        </div>

        <div className="admin-table-frame">
          <div className="admin-table-scroll">
            <table className="admin-data-table">
              <thead>
                <tr>
                  <th>
                    <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("startup")}>
                      Startup / campaign
                    </Button>
                  </th>
                  <th>
                    <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("founder")}>
                      Founder
                    </Button>
                  </th>
                  <th>
                    <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("plan")}>
                      Plan & cycle
                    </Button>
                  </th>
                  <th>Sample approvals</th>
                  <th>
                    <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("usedCredits")}>
                      Credit usage
                    </Button>
                  </th>
                  <th>
                    <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("replies")}>
                      Replies / bounce
                    </Button>
                  </th>
                  <th>
                    <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => toggleSort("status")}>
                      Status
                    </Button>
                  </th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedCampaigns.length ? (
                  paginatedCampaigns.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="admin-company-cell">
                          <span className="admin-company-mark">{row.startup.slice(0, 1)}</span>
                          <span>
                            <strong>{row.startup}</strong>
                            <small>{row.campaignName} · <code>{row.startupId}</code></small>
                          </span>
                        </div>
                      </td>
                      <td>{row.founder}</td>
                      <td>
                        <span className="admin-plan-label">{row.plan}</span>
                        <small style={{ display: "block", color: "var(--admin-soft-muted)" }}>{row.billingCycle}</small>
                      </td>
                      <td>
                        <strong>{row.approvedSamples}/{row.requiredApprovals}</strong>
                        <small style={{ display: "block", color: "var(--admin-soft-muted)" }}>
                          {row.campaignSettingsApproved ? "Settings approved" : "Settings pending"}
                        </small>
                      </td>
                      <td>
                        <div style={{ minWidth: 132 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                            <strong>{numberFormat(row.usedCredits)}</strong>
                            <span>/ {numberFormat(row.totalAllowance)}</span>
                          </div>
                          <div className="admin-progress-track" style={{ marginTop: 4 }} aria-hidden="true">
                            <div className="admin-progress-fill" style={{ width: `${row.utilizationPct}%` }} />
                          </div>
                          <small style={{ color: "var(--admin-soft-muted)" }}>{numberFormat(row.remainingCredits)} left</small>
                        </div>
                      </td>
                      <td>
                        <strong>{numberFormat(row.stats.replies)}</strong> replies
                        <small style={{ display: "block", color: "var(--admin-soft-muted)" }}>
                          {numberFormat(row.stats.bounced)} bounced · {row.stats.deliveryRate}% del.
                        </small>
                      </td>
                      <td><StatusPill>{row.status}</StatusPill></td>
                      <td>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedCampaignId(row.id);
                            setControlNotice("");
                            setConfirmControl(null);
                          }}
                        >
                          <Eye aria-hidden="true" /> View campaign
                        </Button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="admin-empty-cell">No campaigns match the selected filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination">
            <span>
              {filteredCampaigns.length
                ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filteredCampaigns.length)} of ${filteredCampaigns.length}`
                : "0 results"}
            </span>
            <div>
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous page"
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <span>Page {currentPage} of {pageCount}</span>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next page"
                onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
                disabled={currentPage >= pageCount}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </section>

      <p className="admin-scoring-note">
        <ShieldCheck aria-hidden="true" /> Backend endpoints ready via <code>api-service.js</code>: campaign list/detail, batch queues, SES statistics, and permission-checked pause/resume actions.
      </p>
    </>
  );
}
