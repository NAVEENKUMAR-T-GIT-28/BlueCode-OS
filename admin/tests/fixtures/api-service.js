import {
  aiUsage,
  apiUsage,
  auditEvents,
  dashboardSummary,
  documentAcceptanceLogs,
  emailActivity,
  emailCampaigns,
  emailPlanLimits,
  featureUsage,
  hunterCreditsSeries,
  officialLegalDocuments,
  prospectActivity,
  registeredUsers,
  sesCostSeries,
  startups,
  subscriptions,
  supportCategories,
  trendByRange,
  userActivity,
} from "./mock-data.js";
import {
  mapAiUsage,
  mapApiUsage,
  mapAuditEvent,
  mapDashboardSummary,
  mapDocumentAcceptanceLog,
  mapDocumentVersion,
  mapEmailCampaign,
  mapEmailCampaignBatch,
  mapEmailCampaignStats,
  mapEmailPlanLimits,
  mapLegalComplianceSummary,
  mapLegalDocument,
  mapProspectActivity,
  mapStartup,
  mapSubscription,
  mapUser,
  mapUserActivity,
} from "../../src/services/api-mappers.js";
import {
  calculateEngagementScore,
  deriveEngagementBehaviors,
  getEngagementBreakdown,
  getEngagementTier,
  getUpgradeOpportunity,
  isInactiveStartup,
} from "../../src/utils/engagement.js";

/**
 * BlueCode OS - Founder-Only Administration Architecture
 *
 * Fixed role definition: Only Founder Admin is supported.
 * Multiple administrative roles (Super Admin, Support Admin, Viewer) are retired.
 * Public admin registration is strictly prohibited.
 */
export const FOUNDER_ROLE = "Founder Admin";

export const DEFAULT_FOUNDER_IDENTITY = {
  name: "Admin",
  role: FOUNDER_ROLE,
  email: "founder@bluecode.internal",
  hasFullAccess: true,
};

/**
 * API & Data Source Configuration
 *
 * By default (when VITE_API_BASE_URL is unset or VITE_USE_DEMO_DATA !== "false"),
 * the service uses local illustrative demo data from mock-data.js mapped through
 * api-mappers.js. Once the backend is deployed, set VITE_API_BASE_URL and
 * VITE_USE_DEMO_DATA=false to switch async service methods to live HTTP calls.
 */
export function getApiConfig() {
  const env = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};
  const apiBaseUrl = String(env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  const forceDemo = String(env.VITE_USE_DEMO_DATA ?? "").trim().toLowerCase() === "true";
  const liveEnabled = Boolean(apiBaseUrl) && !forceDemo;

  return {
    apiBaseUrl,
    mode: liveEnabled ? "live" : "demo",
    liveEnabled,
  };
}

export class ApiError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

function unwrapPayload(payload) {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    if (payload.data !== undefined) return payload.data;
    if (payload.items !== undefined) return payload.items;
    if (payload.results !== undefined) return payload.results;
  }
  return payload;
}

export async function apiRequest(path, { method = "GET", body, headers = {}, fetchImpl } = {}) {
  const { apiBaseUrl } = getApiConfig();
  if (!apiBaseUrl) {
    throw new ApiError("VITE_API_BASE_URL is not configured; live API calls are disabled.", 0);
  }

  const doFetch = fetchImpl || (typeof fetch !== "undefined" ? fetch : null);
  if (!doFetch) {
    throw new ApiError("Fetch API is unavailable in the current environment.", 0);
  }

  const url = `${apiBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const response = await doFetch(url, {
    method,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!response.ok) {
    const message = parsed?.message || parsed?.error || `Request failed (${response.status})`;
    throw new ApiError(message, response.status, parsed);
  }

  return unwrapPayload(parsed);
}

/**
 * Evaluates whether a session account holds authorized founder admin privileges.
 * Regular startup user accounts or unverified sessions are rejected.
 */
export function verifyFounderAuthorization(sessionUser) {
  if (!sessionUser) {
    return {
      authorized: false,
      reason: "No active session detected. Access restricted to authorized founder account.",
    };
  }

  const role = sessionUser.role || "";
  const isFounder = role === FOUNDER_ROLE || role === "founder_admin";
  if (!isFounder) {
    return {
      authorized: false,
      reason: "Access denied. Regular startup accounts cannot access founder administration features.",
    };
  }

  return {
    authorized: true,
    user: sessionUser,
  };
}

export const adminAuth = {
  getRole: () => FOUNDER_ROLE,

  getCurrentFounder: () => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("bluecode_founder_session");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed && (parsed.role === FOUNDER_ROLE || parsed.role === "founder_admin")) {
            return parsed;
          }
        } catch {
          // ignore corrupted storage
        }
      }

      const startupUserSession = localStorage.getItem("blueCodeActiveSessionV1");
      if (startupUserSession && !startupUserSession.toLowerCase().includes("founder")) {
        return null;
      }
    }

    return DEFAULT_FOUNDER_IDENTITY;
  },

  isFounderAuthorized: () => {
    const current = adminAuth.getCurrentFounder();
    const result = verifyFounderAuthorization(current);
    return result.authorized;
  },
};

/**
 * Computes date-range multiplier for demo usage metrics when switching
 * between 7-day, 30-day, 90-day, and custom date windows.
 */
export function getRangeFactor(range, customStart, customEnd) {
  if (range === "7d") return 0.28;
  if (range === "90d") return 2.75;
  if (range === "custom" && customStart && customEnd) {
    const start = new Date(customStart);
    const end = new Date(customEnd);
    const days = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1);
    return Math.min(3, Math.max(0.1, Number((days / 30).toFixed(2))));
  }
  return 1;
}

/**
 * Joins registered users with their corresponding startup and subscription records
 * (single source of truth; no duplicate startup or subscription database).
 */
export function enrichUserRecord(user, statusOverrides = {}) {
  const mappedUser = mapUser(user);
  const startup = startups.find((item) => item.id === mappedUser.startupId);
  const mappedStartup = startup ? mapStartup(startup) : null;
  const subscription = subscriptions.find((item) => item.startupId === mappedUser.startupId);
  const mappedSubscription = subscription ? mapSubscription(subscription) : null;
  const effectiveStatus = statusOverrides[mappedUser.id] || mappedUser.status;

  return {
    ...mappedUser,
    status: effectiveStatus,
    startupName: mappedStartup?.name || "Unassigned Workspace",
    startupPlan: mappedSubscription?.plan || mappedStartup?.plan || "Starter",
    startupStatus: mappedStartup?.status || "Active",
    startupActiveUsers: mappedStartup?.activeUsers || 1,
    startup: mappedStartup,
    subscription: mappedSubscription,
  };
}

/**
 * Aggregates a tenant-isolated activity & engagement report for a single startup
 * from available activity records (no cross-tenant data leakage).
 */
export function buildStartupReport(startup) {
  if (!startup) return null;
  const mappedStartup = mapStartup(startup);

  const tenantUsers = registeredUsers.filter((u) => u.startupId === mappedStartup.id).map(mapUser);
  const subscription = subscriptions.find((s) => s.startupId === mappedStartup.id);
  const mappedSubscription = subscription ? mapSubscription(subscription) : null;
  const prospectRecord = prospectActivity.find((p) => p.startup === mappedStartup.name) || null;
  const emailRecord = emailActivity.find((e) => e.startup === mappedStartup.name) || null;
  const aiRecord = aiUsage.find((a) => a.startup === mappedStartup.name) || null;
  const activityRecord = userActivity.find((a) => a.startup === mappedStartup.name) || null;

  const behaviors = deriveEngagementBehaviors({
    startup: mappedStartup,
    users: tenantUsers,
    prospectRecord,
    emailRecord,
    activityRecord,
  });
  const score = calculateEngagementScore(behaviors);
  const tier = getEngagementTier(score);
  const breakdown = getEngagementBreakdown(behaviors);
  const inactivity = isInactiveStartup(mappedStartup, activityRecord);
  const upgrade = getUpgradeOpportunity({
    startup: mappedStartup,
    subscription: mappedSubscription,
    score,
    aiRecord,
  });

  const icpsCreated = tenantUsers.reduce((sum, u) => sum + (u.featureUsage?.icpsCreated || 0), 0);

  return {
    ...mappedStartup,
    users: tenantUsers,
    subscription: mappedSubscription,
    behaviors,
    score,
    tier,
    breakdown,
    inactivity,
    upgrade,
    metrics: {
      icpsCreated,
      prospectsResearched: prospectRecord?.researched ?? mappedStartup.prospectsResearched ?? 0,
      decisionMakersIdentified: prospectRecord?.decisionMakers ?? 0,
      prospectsQualified: prospectRecord?.qualified ?? 0,
      buyingSignalsAnalyzed: prospectRecord?.buyingSignals ?? 0,
      emailDraftsGenerated: emailRecord?.drafts ?? mappedStartup.emailDrafts ?? 0,
      emailsApproved: emailRecord?.approved ?? 0,
      emailsSent: emailRecord?.sent ?? 0,
      repliesRecorded: emailRecord?.replies ?? 0,
      aiRequests: aiRecord?.requests ?? 0,
      aiTokens: aiRecord?.tokens ?? 0,
      aiCost: aiRecord?.cost ?? mappedStartup.aiSpend ?? 0,
      aiFailedRequests: aiRecord?.failedRequests ?? 0,
      aiBudgetLimit: aiRecord?.budgetLimit ?? 0,
      aiProvider: aiRecord?.provider || "Anthropic Claude / OpenAI",
      hunterCredits: mappedStartup.hunterCredits ?? 0,
      sessions: activityRecord?.sessions ?? 0,
      activeDays: activityRecord?.activeDays ?? 0,
    },
  };
}

function buildDocumentsIndex(docs) {
  const index = {};
  docs.forEach((doc) => {
    index[doc.id] = doc;
    (doc.aliases || []).forEach((alias) => {
      index[alias] = doc;
    });
  });
  return index;
}

/**
 * Unified Admin API Service
 *
 * Synchronous methods read mapped demo records for immediate rendering & unit tests.
 * Async methods (`fetch*`, `pause*`, `resume*`) route to live backend HTTP endpoints
 * when `VITE_API_BASE_URL` is configured (and demo mode is not forced), or fall back
 * cleanly to mapped demo payloads when running standalone.
 */
export const adminApi = {
  getDataSourceMode: () => getApiConfig().mode,
  isLiveApiEnabled: () => getApiConfig().liveEnabled,

  // Synchronous mapped readers (demo provider)
  getDashboardSummary: () => mapDashboardSummary(dashboardSummary),
  listStartups: () => startups.map(mapStartup),
  listStartupsWithEngagement: () => startups.map((startup) => buildStartupReport(startup)),
  getStartupReport: (startupId) => {
    const startup = startups.find((item) => item.id === startupId);
    return buildStartupReport(startup);
  },
  listUsers: (statusOverrides = {}) => registeredUsers.map((user) => enrichUserRecord(user, statusOverrides)),
  getUserById: (userId, statusOverrides = {}) => {
    const user = registeredUsers.find((item) => item.id === userId);
    return user ? enrichUserRecord(user, statusOverrides) : null;
  },
  listUserActivity: () => userActivity.map(mapUserActivity),
  listAiUsage: () => aiUsage.map(mapAiUsage),
  listProspectActivity: () => prospectActivity.map(mapProspectActivity),
  listEmailActivity: () => emailActivity.map((item) => ({ ...item })),
  listEmailPlanLimits: () => mapEmailPlanLimits(emailPlanLimits),
  listEmailCampaigns: () => {
    const limits = mapEmailPlanLimits(emailPlanLimits);
    return emailCampaigns.map((campaign) => mapEmailCampaign(campaign, limits));
  },
  getEmailCampaign: (campaignId) => {
    const limits = mapEmailPlanLimits(emailPlanLimits);
    const match = emailCampaigns.find((c) => c.id === campaignId || c.startupId === campaignId);
    return match ? mapEmailCampaign(match, limits) : null;
  },
  listSubscriptions: () => subscriptions.map(mapSubscription),
  listApiUsage: () => apiUsage.map(mapApiUsage),
  listAuditEvents: () => auditEvents.map(mapAuditEvent),
  listFeatureUsage: () => featureUsage.map((item) => ({ ...item })),
  listSupportCategories: () => supportCategories.map((item) => ({ ...item })),
  listLegalDocuments: () => officialLegalDocuments.map(mapLegalDocument),
  listDocumentAcceptanceLogs: () => {
    const docs = officialLegalDocuments.map(mapLegalDocument);
    const docsById = buildDocumentsIndex(docs);
    return documentAcceptanceLogs.map((log) => mapDocumentAcceptanceLog(log, docsById));
  },
  getLegalComplianceSummary: () => {
    const documents = adminApi.listLegalDocuments();
    const founders = adminApi.listUsers();
    const logs = adminApi.listDocumentAcceptanceLogs();
    return mapLegalComplianceSummary(null, { documents, founders, logs });
  },
  getDocumentVersion: (documentId, version) => {
    const docs = adminApi.listLegalDocuments();
    const docsById = buildDocumentsIndex(docs);
    const doc = docsById[documentId];
    if (!doc) return null;
    return mapDocumentVersion({
      documentId: doc.id,
      title: doc.title,
      version: version || doc.latestVersion,
      sha256: doc.sha256,
      effectiveDate: doc.effectiveDate,
      publishedAt: doc.publishedAt,
      summary: doc.summary,
      sections: doc.sections,
      isSamplePreview: true,
    });
  },
  getUsageTrend: (range = "30d") => trendByRange[range] ?? trendByRange["30d"],
  getHunterCreditsTrend: (range = "30d") => hunterCreditsSeries[range] ?? hunterCreditsSeries["30d"],
  getSesCostTrend: (range = "30d") => sesCostSeries[range] ?? sesCostSeries["30d"],

  // Async API-ready methods (live HTTP when VITE_API_BASE_URL is set, otherwise mapped demo data)
  async fetchEmailCampaigns() {
    if (!getApiConfig().liveEnabled) {
      return { source: "demo", data: adminApi.listEmailCampaigns() };
    }
    const limits = adminApi.listEmailPlanLimits();
    const raw = await apiRequest("/api/admin/email-campaigns");
    const list = Array.isArray(raw) ? raw : raw?.campaigns || [];
    return { source: "live", data: list.map((item) => mapEmailCampaign(item, limits)) };
  },

  async fetchEmailCampaignDetail(campaignId) {
    if (!getApiConfig().liveEnabled) {
      return { source: "demo", data: adminApi.getEmailCampaign(campaignId) };
    }
    const limits = adminApi.listEmailPlanLimits();
    const [campaignRaw, batchesRaw, statsRaw] = await Promise.all([
      apiRequest(`/api/admin/email-campaigns/${encodeURIComponent(campaignId)}`),
      apiRequest(`/api/admin/email-campaigns/${encodeURIComponent(campaignId)}/batches`),
      apiRequest(`/api/admin/email-campaigns/${encodeURIComponent(campaignId)}/statistics`),
    ]);
    const batches = (Array.isArray(batchesRaw) ? batchesRaw : batchesRaw?.batches || []).map(mapEmailCampaignBatch);
    const stats = mapEmailCampaignStats(statsRaw);
    return {
      source: "live",
      data: mapEmailCampaign({ ...campaignRaw, batches, stats }, limits),
    };
  },

  async pauseEmailCampaign(campaignId, reason = "") {
    if (!getApiConfig().liveEnabled) {
      return {
        source: "demo",
        ok: true,
        campaignId,
        status: "Paused",
        reason: reason || "Paused by Founder Admin in demo preview",
        persistedToBackend: false,
      };
    }
    const res = await apiRequest(`/api/admin/email-campaigns/${encodeURIComponent(campaignId)}/pause`, {
      method: "POST",
      body: { reason },
    });
    return { source: "live", ok: true, persistedToBackend: true, ...res };
  },

  async resumeEmailCampaign(campaignId, reason = "") {
    if (!getApiConfig().liveEnabled) {
      return {
        source: "demo",
        ok: true,
        campaignId,
        status: "Active",
        reason: reason || "Resumed by Founder Admin in demo preview",
        persistedToBackend: false,
      };
    }
    const res = await apiRequest(`/api/admin/email-campaigns/${encodeURIComponent(campaignId)}/resume`, {
      method: "POST",
      body: { reason },
    });
    return { source: "live", ok: true, persistedToBackend: true, ...res };
  },

  async fetchLegalComplianceSummary() {
    if (!getApiConfig().liveEnabled) {
      return { source: "demo", data: adminApi.getLegalComplianceSummary() };
    }
    const raw = await apiRequest("/api/admin/legal-compliance/summary");
    const documents = (raw?.documents || adminApi.listLegalDocuments()).map(mapLegalDocument);
    const logs = adminApi.listDocumentAcceptanceLogs();
    const founders = adminApi.listUsers();
    return {
      source: "live",
      data: mapLegalComplianceSummary(raw, { documents, founders, logs }),
    };
  },

  async fetchDocumentAcceptanceLogs(filters = {}) {
    if (!getApiConfig().liveEnabled) {
      return { source: "demo", data: adminApi.listDocumentAcceptanceLogs() };
    }
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value && value !== "All") params.set(key, String(value));
    });
    const qs = params.toString();
    const raw = await apiRequest(`/api/admin/document-acceptance-logs${qs ? `?${qs}` : ""}`);
    const list = Array.isArray(raw) ? raw : raw?.logs || [];
    const docsById = buildDocumentsIndex(adminApi.listLegalDocuments());
    return { source: "live", data: list.map((item) => mapDocumentAcceptanceLog(item, docsById)) };
  },

  async fetchDocumentVersion(documentId, version) {
    if (!getApiConfig().liveEnabled) {
      return { source: "demo", data: adminApi.getDocumentVersion(documentId, version) };
    }
    const raw = await apiRequest(
      `/api/admin/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(version)}`,
    );
    return { source: "live", data: mapDocumentVersion(raw) };
  },
};

export function downloadCsv(rows, filename) {
  if (typeof document === "undefined" || rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const content = [
    headers.map(quote).join(","),
    ...rows.map((row) => headers.map((header) => quote(row[header])).join(",")),
  ].join("\n");
  const file = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
