import { adminApi as requestAdmin } from "../api.js";

let current = {
  dashboardSummary: {}, startups: [], userActivity: [], aiUsage: [], prospectActivity: [],
  emailActivity: [], subscriptions: [], apiUsage: [], auditEvents: [], trendByRange: {}, featureUsage: [],
};

export function setAdminData(data) {
  if (data && typeof data === "object") current = { ...current, ...data };
}

export async function loadAdminOverview() {
  const result = await requestAdmin("/overview");
  if (!result.dashboardSummary || !Array.isArray(result.startups)) throw new Error("The admin overview response is invalid.");
  setAdminData(result);
  return result;
}

// The UI reads synchronously after the dedicated admin shell loads the database overview.
export const adminApi = {
  getDashboardSummary: () => current.dashboardSummary,
  listStartups: () => current.startups,
  listUserActivity: () => current.userActivity,
  listAiUsage: () => current.aiUsage,
  listProspectActivity: () => current.prospectActivity,
  listEmailActivity: () => current.emailActivity,
  listSubscriptions: () => current.subscriptions,
  listApiUsage: () => current.apiUsage,
  listAuditEvents: () => current.auditEvents,
  listFeatureUsage: () => current.featureUsage,
  getUsageTrend: (range = "30d") => current.trendByRange[range] ?? current.trendByRange["30d"],
};

export function downloadCsv(rows, filename) {
  if (typeof document === "undefined" || rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const quote = (value) => { const raw = String(value ?? ""); const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw; return `"${safe.replaceAll('"', '""')}"`; };
  const content = [headers.map(quote).join(","), ...rows.map((row) => headers.map((header) => quote(row[header])).join(","))].join("\n");
  const file = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
