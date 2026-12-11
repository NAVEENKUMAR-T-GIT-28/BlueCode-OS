import {LegalAcceptancePage} from './LegalAcceptancePage.jsx';
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Download,
  FileBarChart2,
  Gauge,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Menu,
  Network,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
const blueCodeLogo = { url: "/bluecode-logo.png" };
import { Button } from "@/components/ui/button";
import { adminApi, downloadCsv } from "./api-service.js";
import { calculateEngagementScore, getEngagementTier } from "./engagement.js";

const modules = [
  { id: "dashboard", path: "/", label: "Dashboard", icon: LayoutDashboard },
  { id: "startups", path: "/startups", label: "Startup management", icon: Building2 },
  { id: "activity", path: "/activity", label: "User activity", icon: Activity },
  { id: "ai-usage", path: "/ai-usage", label: "AI usage", icon: Sparkles },
  { id: "prospects", path: "/prospects", label: "Prospect management", icon: Target },
  { id: "email", path: "/email", label: "Email activity", icon: Mail },
  { id: "subscriptions", path: "/subscriptions", label: "Subscriptions", icon: CreditCard },
  { id: "apis", path: "/apis", label: "API management", icon: Network },
  { id: "analytics", path: "/analytics", label: "Reports & analytics", icon: BarChart3 },
  { id: "legal", path: "/legal", label: "Legal acceptance", icon: ShieldCheck },
  { id: "support", path: "/support", label: "Support & audit logs", icon: LifeBuoy },
];

const ranges = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
];

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const preciseCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function numberFormat(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

function titleCase(value) {
  return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="admin-page-heading">
      <div>
        <p className="admin-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="admin-page-description">{description}</p>
      </div>
      {action ? <div className="admin-heading-action">{action}</div> : null}
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, detail, tone = "blue", trend }) {
  return (
    <article className="admin-metric">
      <div className={`admin-metric-icon tone-${tone}`}><Icon aria-hidden="true" /></div>
      <div className="admin-metric-copy">
        <p>{label}</p>
        <strong>{value}</strong>
        <span className={trend ? "admin-trend" : "admin-metric-detail"}>
          {trend ? <ArrowUpRight aria-hidden="true" /> : null}{detail}
        </span>
      </div>
    </article>
  );
}

function Panel({ title, subtitle, action, className = "", children }) {
  return (
    <section className={`admin-panel ${className}`}>
      <div className="admin-panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {action ? <div className="admin-panel-action">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

function StatusPill({ children }) {
  const tone = String(children).toLowerCase().replaceAll(" ", "-").replaceAll("·", "");
  return <span className={`admin-status status-${tone}`}>{children}</span>;
}

function ChartTooltip({ active, payload, label, formatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="admin-chart-tooltip">
      <strong>{label}</strong>
      {payload.map((entry) => (
        <span key={entry.dataKey}>
          {entry.name}: {formatter ? formatter(entry.value) : numberFormat(entry.value)}
        </span>
      ))}
    </div>
  );
}

function TableTools({ rows, columns, filename, statusFilter, setStatusFilter, statuses }) {
  const visibleRows = rows.map((row) => Object.fromEntries(
    columns.map((column) => [
      column.label,
      column.exportValue ? column.exportValue(row) : row[column.key],
    ]),
  ));

  return (
    <div className="admin-table-tools">
      {statuses ? (
        <label className="admin-filter-label">
          <span>Status</span>
          <span className="admin-select-wrap">
            <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="All statuses">All statuses</option>
              {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
        </label>
      ) : <span className="admin-table-count">{numberFormat(rows.length)} records</span>}
      <Button variant="outline" size="sm" onClick={() => downloadCsv(visibleRows, filename)} disabled={!visibleRows.length}>
        <Download aria-hidden="true" /> Export CSV
      </Button>
    </div>
  );
}

function DataTable({ rows, columns, search, sortBy, setSortBy, sortDirection, setSortDirection, page, setPage, statusFilter = "All statuses", statusKey = "status" }) {
  const pageSize = 5;
  const filteredRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const matchStatus = statusFilter === "All statuses";
    const filtered = rows.filter((row) => {
      const matchesSearch = !normalizedSearch || columns.some((column) => {
        const value = column.searchValue ? column.searchValue(row) : row[column.key];
        return String(value ?? "").toLowerCase().includes(normalizedSearch);
      });
      const matchesSelectedStatus = matchStatus || row[statusKey] === statusFilter;
      return matchesSearch && matchesSelectedStatus;
    });

    if (!sortBy) return filtered;
    return [...filtered].sort((first, second) => {
      const a = first[sortBy] ?? "";
      const b = second[sortBy] ?? "";
      const comparison = typeof a === "number" && typeof b === "number"
        ? a - b
        : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [columns, rows, search, sortBy, sortDirection, statusFilter, statusKey]);

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paginatedRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const updateSort = (key) => {
    if (sortBy === key) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortBy(key);
      setSortDirection("asc");
    }
    setPage(1);
  };

  return (
    <div className="admin-table-frame">
      <div className="admin-table-scroll">
        <table className="admin-data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col">
                  <Button variant="ghost" size="sm" className="admin-sort-button" onClick={() => updateSort(column.sortKey || column.key)}>
                    {column.label}
                    {sortBy === (column.sortKey || column.key) ? (
                      sortDirection === "asc" ? <ChevronDown aria-label="Sorted ascending" /> : <ArrowDownRight aria-label="Sorted descending" />
                    ) : null}
                  </Button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginatedRows.map((row) => (
              <tr key={row.id}>
                {columns.map((column) => (
                  <td key={column.key}>
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
            {!paginatedRows.length ? (
              <tr><td className="admin-empty-cell" colSpan={columns.length}>No records match these filters.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="admin-pagination">
        <span>{filteredRows.length ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filteredRows.length)} of ${filteredRows.length}` : "0 results"}</span>
        <div>
          <Button variant="outline" size="icon" aria-label="Previous page" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={currentPage === 1}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span>Page {currentPage} of {pageCount}</span>
          <Button variant="outline" size="icon" aria-label="Next page" onClick={() => setPage(Math.min(pageCount, currentPage + 1))} disabled={currentPage >= pageCount}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function TrendChart({ data, metric = "aiSpend", formatter }) {
  return (
    <div className="admin-chart" aria-label="Usage trend chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="4 5" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 11 }} />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 10 }} tickFormatter={formatter || numberFormat} />
          <Tooltip content={<ChartTooltip formatter={formatter} />} />
          <Area type="monotone" dataKey={metric} name={metric === "aiSpend" ? "AI spend" : titleCase(metric)} stroke="var(--chart-1)" strokeWidth={2.5} fill="var(--chart-area)" activeDot={{ r: 4, fill: "var(--chart-1)" }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function FeatureChart({ data }) {
  return (
    <div className="admin-chart" aria-label="Feature usage chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 10, left: 20, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 10 }} />
          <YAxis dataKey="feature" type="category" width={142} axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 10 }} />
          <Tooltip content={<ChartTooltip />} />
          <Bar dataKey="usage" name="Actions" fill="var(--chart-2)" radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function Dashboard({ onNavigate, range, setRange, search }) {
  const summary = adminApi.getDashboardSummary();
  const trend = adminApi.getUsageTrend(range);
  const recentActivity = adminApi.listUserActivity().filter((item) => !search || `${item.founder} ${item.startup} ${item.mostUsedFeature}`.toLowerCase().includes(search.toLowerCase())).slice(0, 4);

  return (
    <>
      <PageHeading
        eyebrow="PLATFORM OVERVIEW"
        title="Good morning, Admin."
        description="A clear view of founder engagement, platform usage and operating costs."
        action={<Button onClick={() => downloadCsv([summary], "bluecode-platform-summary.csv")}><Download aria-hidden="true" /> Export summary</Button>}
      />
      <div className="admin-metric-grid">
        <MetricCard icon={Building2} label="Registered startups" value={numberFormat(summary.registeredStartups)} detail={`${numberFormat(summary.activeStartups)} active now`} trend />
        <MetricCard icon={Sparkles} label="AI spend" value={preciseCurrency.format(summary.aiSpend)} detail={`${numberFormat(summary.aiRequests)} AI requests`} tone="teal" />
        <MetricCard icon={Target} label="Prospects researched" value={numberFormat(summary.prospectsResearched)} detail="Across all customer workspaces" tone="green" />
        <MetricCard icon={Mail} label="Email drafts generated" value={numberFormat(summary.emailDraftsGenerated)} detail="Aggregate activity only" tone="amber" />
      </div>
      <div className="admin-content-grid overview-grid">
        <Panel
          title="Recorded AI usage cost"
          subtitle="Internal workflow costs recorded over the selected period"
          action={<RangeSelect range={range} setRange={setRange} />}
          className="admin-chart-panel"
        >
          <div className="admin-chart-summary"><strong>{preciseCurrency.format(summary.aiSpend)}</strong><span><ArrowUpRight aria-hidden="true" /> 8.4% vs prior period</span></div>
          <TrendChart data={trend} formatter={(value) => currency.format(value)} />
        </Panel>
        <Panel title="Feature activity" subtitle="Most-used founder workflow actions">
          <FeatureChart data={adminApi.listFeatureUsage()} />
          <p className="admin-footnote">Counts come from recorded workflow usage. This view excludes message content.</p>
        </Panel>
      </div>
      <div className="admin-content-grid overview-lower-grid">
        <Panel title="Founder activity" subtitle="Recent workspace engagement at a glance" action={<Button variant="ghost" size="sm" onClick={() => onNavigate("/activity")}>View activity <ArrowRight aria-hidden="true" /></Button>}>
          <div className="admin-activity-list">
            {recentActivity.map((item) => (
              <div className="admin-activity-row" key={item.id}>
                <span className="admin-activity-icon"><Activity aria-hidden="true" /></span>
                <div><strong>{item.founder} <span>· {item.startup}</span></strong><p>{item.sessions} sessions · {item.featuresUsed} features used · {item.mostUsedFeature}</p></div>
                <span className="admin-activity-time">{item.lastSeen}</span>
              </div>
            ))}
          </div>
        </Panel>
          <Panel title="Subscription snapshot" subtitle="Current database status by workspace" action={<Button variant="ghost" size="sm" onClick={() => onNavigate("/subscriptions")}>Subscriptions <ArrowRight aria-hidden="true" /></Button>}>
          <div className="admin-subscription-snapshot">
            <div><span>Monthly recurring revenue</span><strong>{currency.format(summary.monthlyRecurringRevenue)}</strong></div>
            <div><span>Active subscriptions</span><strong>{numberFormat(summary.activeSubscriptions || 0)}</strong></div>
            <div><span>Trials in progress</span><strong>{numberFormat(summary.trials || 0)}</strong></div>
            <div><span>Decision-maker searches</span><strong>{numberFormat(summary.hunterCredits || 0)}</strong></div>
          </div>
          <p className="admin-footnote">Subscription and usage values are read from the platform database.</p>
        </Panel>
      </div>
    </>
  );
}

function RangeSelect({ range, setRange }) {
  return (
    <label className="admin-range-select">
      <CalendarDays aria-hidden="true" />
      <select aria-label="Reporting period" value={range} onChange={(event) => setRange(event.target.value)}>
        {ranges.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      <ChevronDown aria-hidden="true" />
    </label>
  );
}

function StartupsPage({ common, onStartupStatusChange }) {
  const rows = adminApi.listStartups().map((startup) => ({
    ...startup,
    score: calculateEngagementScore(startup.engagement),
    tier: getEngagementTier(calculateEngagementScore(startup.engagement)),
  }));
  const columns = [
    { key: "name", label: "Startup", searchValue: (row) => `${row.name} ${row.founder}`, render: (row) => <div className="admin-company-cell"><span className="admin-company-mark">{row.name.slice(0, 1)}</span><span><strong>{row.name}</strong><small>Founder {row.founder}</small></span></div> },
    { key: "plan", label: "Plan", render: (row) => <span className="admin-plan-label">{row.plan}</span> },
    { key: "status", label: "Status", render: (row) => <StatusPill>{row.status}</StatusPill> },
    { key: "score", label: "Engagement", render: (row) => <div className="admin-score-cell"><strong>{row.score}</strong><StatusPill>{row.tier}</StatusPill></div> },
    { key: "aiSpend", label: "AI spend", render: (row) => preciseCurrency.format(row.aiSpend) },
    { key: "hunterCredits", label: "Decision-maker searches", render: (row) => numberFormat(row.hunterCredits) },
    { key: "lastActive", label: "Last active" },
    { key: "actions", label: "Platform access", render: (row) => <Button variant={row.platformStatus === "active" ? "outline" : "secondary"} size="sm" onClick={() => onStartupStatusChange?.(row)}>{row.platformStatus === "active" ? "Suspend" : "Activate"}</Button> },
  ];

  return (
    <>
      <PageHeading eyebrow="CUSTOMER ACCOUNTS" title="Startup management" description="Review and control workspace access, subscriptions, founder activity, and usage." action={<Button variant="outline" onClick={() => downloadCsv(rows.map((row) => ({ Startup: row.name, Founder: row.founder, FounderEmail: row.founderEmail, Plan: row.plan, Status: row.status, "Engagement score": row.score, "AI spend (INR)": row.aiSpend, "Decision-maker searches": row.hunterCredits, "Last active": row.lastActive })), "bluecode-startups.csv")}><Download aria-hidden="true" /> Export startups</Button>} />
      <div className="admin-metric-grid admin-metric-grid-compact">
        <MetricCard icon={Building2} label="Registered startups" value={numberFormat(rows.length)} detail="All platform workspaces" />
        <MetricCard icon={Gauge} label="Engaged founders" value={rows.filter((row) => row.tier === "Engaged").length} detail="Score of 70 or higher" tone="green" />
        <MetricCard icon={Clock3} label="At-risk accounts" value={rows.filter((row) => row.tier === "At risk").length} detail="May need a check-in" tone="amber" />
      </div>
      <Panel title="Customer directory" subtitle="Engagement is an internal guide, not a measure of customer success.">
        <TableTools rows={rows} columns={columns} filename="bluecode-startups.csv" statusFilter={common.statusFilter} setStatusFilter={common.setStatusFilter} statuses={["Active", "Trial", "At risk"]} />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
      <p className="admin-scoring-note"><ShieldCheck aria-hidden="true" /> Engagement scores are computed from recorded workflow activity.</p>
    </>
  );
}

function ActivityPage({ common }) {
  const rows = adminApi.listUserActivity();
  const columns = [
    { key: "founder", label: "Founder" },
    { key: "startup", label: "Startup" },
    { key: "activityCount", label: "Recorded activities" },
    { key: "activeDays", label: "Active days" },
    { key: "featuresUsed", label: "Features used" },
    { key: "mostUsedFeature", label: "Most-used feature" },
    { key: "lastSeen", label: "Last active" },
  ];
  const totalActivities = rows.reduce((total, row) => total + row.activityCount, 0);

  return (
    <>
      <PageHeading eyebrow="FOUNDER ACTIVITY" title="User activity tracking" description="Understand return frequency, session patterns and feature adoption without collecting keystrokes or screen recordings." />
      <div className="admin-metric-grid admin-metric-grid-compact">
        <MetricCard icon={Users} label="Founder workspaces" value={rows.length} detail="Across all startups" />
        <MetricCard icon={Activity} label="Recorded activities" value={numberFormat(totalActivities)} detail="Stored workspace events" tone="teal" />
        <MetricCard icon={Target} label="Average features used" value={rows.length ? (rows.reduce((total, row) => total + row.featuresUsed, 0) / rows.length).toFixed(1) : "0"} detail="Per startup" tone="green" />
      </div>
      <Panel title="Founder-wise activity" subtitle="Activity counts are aggregated by startup and founder; no individual prospect data is exposed.">
        <TableTools rows={rows} columns={columns} filename="bluecode-user-activity.csv" />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
    </>
  );
}

function AiUsagePage({ common, range, setRange }) {
  const rows = adminApi.listAiUsage();
  const totalRequests = rows.reduce((total, row) => total + row.requests, 0);
  const totalUnits = rows.reduce((total, row) => total + row.units, 0);
  const totalCost = rows.reduce((total, row) => total + row.cost, 0);
  const columns = [
    { key: "startup", label: "Startup" },
    { key: "provider", label: "Workflow" },
    { key: "requests", label: "Requests", render: (row) => numberFormat(row.requests) },
    { key: "units", label: "Recorded units", render: (row) => numberFormat(row.units) },
    { key: "cost", label: "Recorded cost", render: (row) => preciseCurrency.format(row.cost) },
    { key: "period", label: "Period" },
  ];

  return (
    <>
      <PageHeading eyebrow="AI OPERATIONS" title="AI usage monitoring" description="Track recorded AI workflow requests, units, and costs across startup accounts." action={<Button variant="outline" onClick={() => downloadCsv(rows.map((row) => ({ Startup: row.startup, Workflow: row.provider, Requests: row.requests, Units: row.units, "Recorded cost (INR)": row.cost, Period: row.period })), "bluecode-ai-usage.csv")}><Download aria-hidden="true" /> Export usage</Button>} />
      <div className="admin-metric-grid admin-metric-grid-compact">
        <MetricCard icon={Zap} label="AI requests" value={numberFormat(totalRequests)} detail="Across all workspaces" />
        <MetricCard icon={Sparkles} label="Recorded units" value={numberFormat(totalUnits)} detail="Aggregate workflow usage" tone="teal" />
        <MetricCard icon={CircleDollarSign} label="Recorded AI cost" value={preciseCurrency.format(totalCost)} detail="INR · database records" tone="amber" />
      </div>
      <Panel title="AI cost trend" subtitle="Recorded internal workflow cost by selected time range" action={<RangeSelect range={range} setRange={setRange} />} className="admin-chart-panel admin-single-chart">
        <TrendChart data={adminApi.getUsageTrend(range)} formatter={(value) => currency.format(value)} />
      </Panel>
      <Panel title="Customer-wise AI consumption" subtitle="Usage is shown in aggregate. No prompt or generated content is included.">
        <TableTools rows={rows} columns={columns} filename="bluecode-ai-usage.csv" />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
    </>
  );
}

function ProspectsPage({ common }) {
  const rows = adminApi.listProspectActivity();
  const total = rows.reduce((sum, row) => sum + row.researched, 0);
  const qualified = rows.reduce((sum, row) => sum + row.qualified, 0);
  const decisionMakers = rows.reduce((sum, row) => sum + row.decisionMakers, 0);
  const columns = [
    { key: "startup", label: "Startup" },
    { key: "researched", label: "Researched", render: (row) => numberFormat(row.researched) },
    { key: "qualified", label: "Qualified", render: (row) => numberFormat(row.qualified) },
    { key: "decisionMakers", label: "Decision-makers", render: (row) => numberFormat(row.decisionMakers) },
    { key: "buyingSignals", label: "Signals analyzed", render: (row) => numberFormat(row.buyingSignals) },
    { key: "engagementScore", label: "Engagement", render: (row) => <span className="admin-score-value">{row.engagementScore}/100</span> },
  ];

  return (
    <>
      <PageHeading eyebrow="SALES WORKFLOWS" title="Prospect management" description="Monitor research volume, qualification and buying-signal analysis by startup." />
      <div className="admin-metric-grid admin-metric-grid-compact">
        <MetricCard icon={Search} label="Prospects researched" value={numberFormat(total)} detail="Across all workspaces" />
        <MetricCard icon={Check} label="Prospects qualified" value={numberFormat(qualified)} detail="Qualification actions" tone="green" />
        <MetricCard icon={Users} label="Decision-makers found" value={numberFormat(decisionMakers)} detail="No contact details shown" tone="teal" />
      </div>
      <Panel title="Startup-wise prospect activity" subtitle="Only aggregate workflow counts are shown; prospect identities and contact details are excluded.">
        <TableTools rows={rows} columns={columns} filename="bluecode-prospect-activity.csv" />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
    </>
  );
}

function EmailActivityPage({ common }) {
  const rows = adminApi.listEmailActivity();
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  const columns = [
    { key: "startup", label: "Startup" },
    { key: "drafts", label: "Drafts generated", render: (row) => numberFormat(row.drafts) },
    { key: "approved", label: "Approved", render: (row) => numberFormat(row.approved) },
    { key: "sent", label: "Sent", render: (row) => numberFormat(row.sent) },
    { key: "bounced", label: "Bounced", render: (row) => numberFormat(row.bounced) },
    { key: "replies", label: "Replies", render: (row) => numberFormat(row.replies) },
  ];

  return (
    <>
      <PageHeading eyebrow="OUTREACH OPERATIONS" title="Email activity" description="See aggregate draft, approval, delivery and reply counts without exposing message text or recipients." />
      <div className="admin-metric-grid admin-metric-grid-compact">
        <MetricCard icon={Mail} label="Drafts generated" value={numberFormat(sum("drafts"))} detail="All customer workspaces" />
        <MetricCard icon={Check} label="Approved" value={numberFormat(sum("approved"))} detail="Founder-approved drafts" tone="green" />
        <MetricCard icon={ArrowUpRight} label="Emails sent" value={numberFormat(sum("sent"))} detail="Aggregate count only" tone="teal" />
        <MetricCard icon={Activity} label="Replies recorded" value={numberFormat(sum("replies"))} detail="Email contents excluded" tone="amber" />
      </div>
      <Panel title="Startup-wise email activity" subtitle="Counts only. Email subject, body, recipient and provider payloads are not displayed.">
        <TableTools rows={rows} columns={columns} filename="bluecode-email-activity.csv" />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
    </>
  );
}

function SubscriptionsPage({ common, onSubscriptionStatusChange }) {
  const rows = adminApi.listSubscriptions();
  const active = rows.filter((row) => row.status === "Active").length;
  const trials = rows.filter((row) => row.status === "Trial").length;
  const revenue = rows.filter((row) => row.status === "Active").reduce((total, row) => total + row.amount, 0);
  const columns = [
    { key: "startup", label: "Startup" },
    { key: "plan", label: "Plan" },
    { key: "status", label: "Status", render: (row) => <div className="admin-subscription-status"><StatusPill>{row.status}</StatusPill><select aria-label={`Set ${row.startup} subscription status`} value={row.statusValue || "none"} disabled={!row.subscriptionId} onChange={(event) => onSubscriptionStatusChange?.(row, event.target.value)}><option value="trialing">Trial</option><option value="active">Active</option><option value="expired">Expired</option><option value="cancelled">Cancelled</option></select></div> },
    { key: "amount", label: "Monthly amount", render: (row) => preciseCurrency.format(row.amount) },
    { key: "payment", label: "Payment status", render: (row) => <StatusPill>{row.payment}</StatusPill> },
    { key: "nextDate", label: "Next billing date" },
  ];

  return (
    <>
      <PageHeading eyebrow="CUSTOMER BILLING" title="Subscription management" description="Review and update plans and subscription state across all startup accounts." action={<Button variant="outline" onClick={() => downloadCsv(rows.map((row) => ({ Startup: row.startup, Plan: row.plan, Status: row.status, "Monthly amount (INR)": row.amount, "Payment status": row.payment, "Next billing date": row.nextDate })), "bluecode-subscriptions.csv")}><Download aria-hidden="true" /> Export subscriptions</Button>} />
      <div className="admin-metric-grid admin-metric-grid-compact">
        <MetricCard icon={CreditCard} label="Active subscriptions" value={active} detail="Platform records" />
        <MetricCard icon={Clock3} label="Trials in progress" value={trials} detail="Platform records" tone="teal" />
        <MetricCard icon={CircleDollarSign} label="Plan value" value={currency.format(revenue)} detail="INR · configured plan prices" tone="green" />
      </div>
      <Panel title="Plan and subscription status" subtitle="Status changes update the platform database and are recorded in the admin audit log.">
        <TableTools rows={rows} columns={columns} filename="bluecode-subscriptions.csv" statusFilter={common.statusFilter} setStatusFilter={common.setStatusFilter} statuses={["Active", "Trial", "Past due", "Cancelled", "None"]} />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
    </>
  );
}

function ApisPage({ common }) {
  const rows = adminApi.listApiUsage();
  const totalSpend = rows.reduce((total, row) => total + row.spend, 0);
  const columns = [
    { key: "provider", label: "Workflow" },
    { key: "category", label: "Usage source" },
    { key: "requests", label: "Requests", render: (row) => numberFormat(row.requests) },
    { key: "units", label: "Usage units" },
    { key: "spend", label: "Recorded cost", render: (row) => preciseCurrency.format(row.spend) },
    { key: "status", label: "Status", render: (row) => <StatusPill>{row.status}</StatusPill> },
  ];

  return (
    <>
      <PageHeading eyebrow="INTEGRATION COSTS" title="API management" description="Monitor internal workflow usage and cost records. Provider integrations are not connected." />
      <div className="admin-metric-grid admin-metric-grid-compact">
        <MetricCard icon={KeyRound} label="Usage categories" value={rows.length} detail="Internal workflow records" />
        <MetricCard icon={CircleDollarSign} label="Recorded cost" value={preciseCurrency.format(totalSpend)} detail="INR · from usage events" tone="amber" />
        <MetricCard icon={Zap} label="Decision-maker searches" value={numberFormat(adminApi.getDashboardSummary().hunterCredits || 0)} detail="Aggregate usage units" tone="teal" />
      </div>
      <Panel title="Workflow consumption" subtitle="Counts and costs come from internal usage_events records.">
        <TableTools rows={rows} columns={columns} filename="bluecode-api-usage.csv" />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
    </>
  );
}

function AnalyticsPage({ common, range, setRange }) {
  const rows = adminApi.listStartups().map((startup) => ({
    id: startup.id,
    startup: startup.name,
    founder: startup.founder,
    prospects: startup.prospectsResearched,
    drafts: startup.emailDrafts,
    aiSpend: startup.aiSpend,
    hunterCredits: startup.hunterCredits,
    score: calculateEngagementScore(startup.engagement),
  }));
  const columns = [
    { key: "startup", label: "Startup", searchValue: (row) => `${row.startup} ${row.founder}` },
    { key: "prospects", label: "Prospects researched", render: (row) => numberFormat(row.prospects) },
    { key: "drafts", label: "Email drafts", render: (row) => numberFormat(row.drafts) },
    { key: "aiSpend", label: "AI spend", render: (row) => preciseCurrency.format(row.aiSpend) },
    { key: "hunterCredits", label: "Decision-maker searches", render: (row) => numberFormat(row.hunterCredits) },
    { key: "score", label: "Engagement score", render: (row) => `${row.score}/100` },
  ];

  return (
    <>
      <PageHeading eyebrow="PLATFORM INTELLIGENCE" title="Reports & analytics" description="Compare startup-wise performance, feature usage and operating costs." action={<RangeSelect range={range} setRange={setRange} />} />
      <div className="admin-content-grid overview-grid">
        <Panel title="Prospect research trend" subtitle="Aggregate research activity in the selected time range" className="admin-chart-panel">
          <TrendChart data={adminApi.getUsageTrend(range)} metric="prospects" />
        </Panel>
        <Panel title="Feature-wise usage" subtitle="Aggregate workflow activity">
          <FeatureChart data={adminApi.listFeatureUsage()} />
        </Panel>
      </div>
      <Panel title="Startup-wise analytics" subtitle="Compare usage and engagement without accessing customer prospect details.">
        <TableTools rows={rows} columns={columns} filename="bluecode-startup-analytics.csv" />
        <DataTable {...common} rows={rows} columns={columns} />
      </Panel>
      <p className="admin-footnote admin-standalone-note"><FileBarChart2 aria-hidden="true" /> Reports are built from platform database records. Monetary values use INR plan and usage fields.</p>
    </>
  );
}

function SupportPage({ common }) {
  const rows = adminApi.listAuditEvents();
  const columns = [
    { key: "time", label: "Time" },
    { key: "actor", label: "Actor" },
    { key: "event", label: "Event" },
    { key: "area", label: "Area" },
    { key: "level", label: "Type", render: (row) => <StatusPill>{row.level}</StatusPill> },
  ];
  return (
    <>
      <PageHeading eyebrow="OPERATIONS & GOVERNANCE" title="Support & audit logs" description="Review founder activity and Super Admin actions recorded by the platform." action={<Button variant="outline" onClick={() => downloadCsv(rows, "bluecode-audit-log.csv")}><Download aria-hidden="true" /> Export audit log</Button>} />
      <div className="admin-content-grid support-grid">
        <Panel title="Super Admin access" subtitle="A separate identity store and session token protect platform-wide operations.">
          <div className="admin-guardrail-list">
            <p><ShieldCheck aria-hidden="true" /><span><strong>Separate admin accounts</strong><small>Admin identities are not founder workspace users</small></span></p>
            <p><KeyRound aria-hidden="true" /><span><strong>Revocable admin sessions</strong><small>Sessions expire after eight hours and logout revokes them</small></span></p>
            <p><Users aria-hidden="true" /><span><strong>Global platform access</strong><small>Startup-wide monitoring and actions require Super Admin authorization</small></span></p>
          </div>
        </Panel>
      </div>
      <Panel title="Platform audit events" subtitle="Events are stored in the administrator audit log and founder audit log.">
        <TableTools rows={rows} columns={columns} filename="bluecode-audit-log.csv" statusFilter={common.statusFilter} setStatusFilter={common.setStatusFilter} statuses={["Info", "Notice"]} />
        <DataTable {...common} rows={rows} columns={columns} statusKey="level" />
      </Panel>
    </>
  );
}

export function AdminApp({ module = "dashboard", onNavigate, adminUser = {}, onStartupStatusChange, onSubscriptionStatusChange }) {
  const [query, setQuery] = useState("");
  const [range, setRange] = useState("30d");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [sortBy, setSortBy] = useState("");
  const [sortDirection, setSortDirection] = useState("asc");
  const [page, setPage] = useState(1);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const activeModule = modules.find((item) => item.id === module) || modules[0];

  useEffect(() => {
    setQuery("");
    setStatusFilter("All statuses");
    setSortBy("");
    setSortDirection("asc");
    setPage(1);
  }, [module]);

  const common = {
    search: query,
    sortBy,
    setSortBy,
    sortDirection,
    setSortDirection,
    page,
    setPage,
    statusFilter,
    setStatusFilter,
  };

  const navigateTo = (path) => {
    setMobileOpen(false);
    setNotificationsOpen(false);
    if (typeof onNavigate === "function") onNavigate(path);
  };

  return (
    <div className="bluecode-admin">
      {mobileOpen ? <Button variant="ghost" className="admin-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}
      <aside className={`admin-sidebar ${mobileOpen ? "admin-sidebar-open" : ""}`}>
        <div className="admin-brand">
          <img src={blueCodeLogo.url} alt="BlueCode" />
          <span className="admin-brand-divider" />
          <span className="admin-brand-label">ADMIN<br />PANEL</span>
          <Button variant="ghost" size="icon" className="admin-mobile-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X /></Button>
        </div>
        <div className="admin-workspace-tag"><ShieldCheck aria-hidden="true" /><span>Internal workspace</span><span className="admin-status-dot" /></div>
        <p className="admin-nav-label">WORKSPACE</p>
        <nav className="admin-nav" aria-label="Admin modules">
          {modules.map((item) => {
            const Icon = item.icon;
            return (
              <Button key={item.id} variant="ghost" className={`admin-nav-item ${item.id === module ? "is-active" : ""}`} aria-current={item.id === module ? "page" : undefined} onClick={() => navigateTo(item.path)}>
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === module ? <span className="admin-nav-current" /> : null}
              </Button>
            );
          })}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-security-note"><ShieldCheck aria-hidden="true" /><p><strong>Super Admin</strong><span>Global platform access is audited.</span></p></div>
          <div className="admin-sidebar-footer"><span>BLUECODE OS</span><span>Control plane · v1.0</span></div>
        </div>
      </aside>
      <div className="admin-main-area">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <Button variant="ghost" size="icon" className="admin-mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu /></Button>
            <div className="admin-breadcrumb"><span>BlueCode OS</span><ChevronRight aria-hidden="true" /><strong>{activeModule.label}</strong></div>
          </div>
          <div className="admin-topbar-right">
            <label className="admin-search">
              <Search aria-hidden="true" />
              <input type="search" aria-label="Search current module" placeholder="Search current module" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
              {query ? <Button variant="ghost" size="icon" aria-label="Clear search" onClick={() => setQuery("")}><X /></Button> : null}
            </label>
            <span className="admin-super-admin-badge">Super Admin</span>
            <div className="admin-notification-wrap">
              <Button variant="outline" size="icon" className="admin-notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Bell aria-hidden="true" /><span /></Button>
              {notificationsOpen ? <div className="admin-notification-popover" role="status"><strong>System overview</strong><span>Operational alerts are not configured.</span></div> : null}
            </div>
            <div className="admin-user-chip"><span className="admin-user-avatar">{(adminUser.name || 'S').slice(0, 1).toUpperCase()}</span><span><strong>{adminUser.name || 'Super Admin'}</strong><small>Super Admin</small></span></div>
          </div>
        </header>
        <main className="admin-content">
          <div className="admin-demo-banner"><span className="admin-demo-indicator" /><p><strong>Platform control plane</strong><span>Global startup, usage, activity, and subscription records</span></p><span className="admin-demo-badge">LIVE DATA</span></div>
          <div className="admin-module-content">
            {module === "dashboard" ? <Dashboard onNavigate={navigateTo} range={range} setRange={setRange} search={query} /> : null}
            {module === "startups" ? <StartupsPage common={common} onStartupStatusChange={onStartupStatusChange} /> : null}
            {module === "activity" ? <ActivityPage common={common} /> : null}
            {module === "ai-usage" ? <AiUsagePage common={common} range={range} setRange={setRange} /> : null}
            {module === "prospects" ? <ProspectsPage common={common} /> : null}
            {module === "email" ? <EmailActivityPage common={common} /> : null}
            {module === "subscriptions" ? <SubscriptionsPage common={common} onSubscriptionStatusChange={onSubscriptionStatusChange} /> : null}
            {module === "apis" ? <ApisPage common={common} /> : null}
            {module === "analytics" ? <AnalyticsPage common={common} range={range} setRange={setRange} /> : null}
            {module === "legal" ? <LegalAcceptancePage /> : null}
            {module === "support" ? <SupportPage common={common} /> : null}
          </div>
          <footer className="admin-footer"><span>BlueCode OS control plane</span><span><ShieldCheck aria-hidden="true" /> Dedicated Super Admin session</span></footer>
        </main>
      </div>
    </div>
  );
}
