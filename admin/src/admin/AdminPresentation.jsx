import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Building2,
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
  LogOut,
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
import { Button } from "@/components/ui/button";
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

function DataTable({rows:paginatedRows,columns,page:currentPage=1,total=paginatedRows.length,pageSize=25,setPage,sortBy,setSortBy,sortDirection,setSortDirection}){
 const pageCount=Math.max(1,Math.ceil(total/pageSize));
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
                  <Button variant="ghost" size="sm" className="admin-sort-button" disabled={!setPage || column.sortable === false} onClick={() => updateSort(column.sortKey || column.key)}>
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
              <tr key={row.id ?? row.code}>
                {columns.map((column) => (
                  <td key={column.key}>
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
            {!paginatedRows.length ? (
              <tr><td className="admin-empty-cell" colSpan={columns.length}>No results found.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="admin-pagination">
        <span>{total ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, total)} of ${total}` : "0 results"}</span>
        <div>
          <Button variant="outline" size="icon" aria-label="Previous page" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={!setPage || currentPage === 1}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span>Page {currentPage} of {pageCount}</span>
          <Button variant="outline" size="icon" aria-label="Next page" onClick={() => setPage(Math.min(pageCount, currentPage + 1))} disabled={!setPage || currentPage >= pageCount}>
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
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 12 }} />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 12 }} tickFormatter={formatter || numberFormat} />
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
        <BarChart data={data.map((row, index) => ({ ...row, fill: `var(--chart-${index % 5 + 1})` }))} layout="vertical" margin={{ top: 0, right: 10, left: 20, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 12 }} />
          <YAxis dataKey="feature" type="category" width={155} axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 12 }} />
          <Tooltip content={<ChartTooltip />} />
          <Bar dataKey="usage" name="Actions" fill="var(--chart-2)" radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function getAdminGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning, Admin!";
  if (hour >= 12 && hour < 17) return "Good afternoon, Admin!";
  return "Good evening, Admin!";
}


export function DateRangeControls({ range, setRange, customStart, setCustomStart, customEnd, setCustomEnd }) {
  return (
    <div className="admin-date-controls">
      <label className="admin-range-select">
        <Clock3 aria-hidden="true" />
        <select aria-label="Reporting period" value={range} onChange={(event) => setRange(event.target.value)}>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="custom">Custom range</option>
        </select>
        <ChevronDown aria-hidden="true" />
      </label>
      {range === "custom" ? (
        <div className="admin-custom-dates">
          <input type="date" aria-label="Start date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
          <span>to</span>
          <input type="date" aria-label="End date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
        </div>
      ) : null}
    </div>
  );
}


export {PageHeading,MetricCard,Panel,DataTable,StatusPill,TrendChart,FeatureChart,getAdminGreeting};
