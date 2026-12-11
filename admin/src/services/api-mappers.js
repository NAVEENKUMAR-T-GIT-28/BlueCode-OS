/**
 * BlueCode OS Admin Panel – API Response Mapping Layer
 *
 * Normalizes raw backend JSON payloads (supporting snake_case and camelCase
 * conventions) and illustrative demo data into consistent frontend view models.
 * UI components consume only mapped shapes from this module.
 */

export const DEFAULT_EMAIL_PLAN_LIMITS = {
  Starter: {
    plan: "Starter",
    prospects: 200,
    qualified: 100,
    initial: 100,
    approvals: 10,
    automatedInitial: 90,
    followUp1: 100,
    followUp2: 100,
    total: 300,
  },
  Growth: {
    plan: "Growth",
    prospects: 400,
    qualified: 200,
    initial: 200,
    approvals: 20,
    automatedInitial: 180,
    followUp1: 200,
    followUp2: 200,
    total: 600,
  },
  Pro: {
    plan: "Pro",
    prospects: 800,
    qualified: 400,
    initial: 400,
    approvals: 40,
    automatedInitial: 360,
    followUp1: 400,
    followUp2: 400,
    total: 1200,
  },
};

function pick(obj, ...keys) {
  if (!obj || typeof obj !== "object") return undefined;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) {
      return obj[key];
    }
  }
  return undefined;
}

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toPercent(numerator, denominator) {
  if (!denominator || denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

export function normalizeCampaignStatus(rawStatus) {
  const normalized = String(rawStatus ?? "")
    .trim()
    .toLowerCase()
    .replaceAll("_", " ")
    .replaceAll("-", " ");

  if (normalized === "awaiting approval" || normalized === "pending approval") return "Awaiting Approval";
  if (normalized === "scheduled") return "Scheduled";
  if (normalized === "active" || normalized === "running") return "Active";
  if (normalized === "paused") return "Paused";
  if (normalized === "completed" || normalized === "done") return "Completed";
  if (normalized === "failed" || normalized === "error") return "Failed";
  return rawStatus ? String(rawStatus) : "Awaiting Approval";
}

export function normalizeDocumentStatus(rawStatus) {
  const normalized = String(rawStatus ?? "")
    .trim()
    .toLowerCase()
    .replaceAll("_", " ")
    .replaceAll("-", " ");

  if (normalized === "accepted") return "Accepted";
  if (normalized === "outdated" || normalized === "superseded" || normalized === "expired") return "Outdated";
  if (normalized === "not accepted" || normalized === "declined" || normalized === "pending") return "Not Accepted";
  return rawStatus ? String(rawStatus) : "Not Accepted";
}

export function maskSessionId(sessionId) {
  const raw = String(sessionId ?? "").trim();
  if (!raw) return "Not recorded";
  if (raw.length <= 8) return `${raw.slice(0, 2)}••••`;
  return `${raw.slice(0, 8)}••••${raw.slice(-4)}`;
}

export function maskIpAddress(ipAddress) {
  const raw = String(ipAddress ?? "").trim();
  if (!raw) return "Not recorded";
  if (raw.includes(".")) {
    const parts = raw.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.•••.${parts[3]}`;
    }
  }
  if (raw.includes(":")) {
    const parts = raw.split(":");
    return `${parts.slice(0, 2).join(":")}:••••:${parts.slice(-1)[0]}`;
  }
  return "•••.•••.•••";
}

export function mapDashboardSummary(raw = {}) {
  return {
    registeredStartups: toNumber(pick(raw, "registeredStartups", "registered_startups")),
    activeStartups: toNumber(pick(raw, "activeStartups", "active_startups")),
    prospectsResearched: toNumber(pick(raw, "prospectsResearched", "prospects_researched")),
    emailDraftsGenerated: toNumber(pick(raw, "emailDraftsGenerated", "email_drafts_generated")),
    aiRequests: toNumber(pick(raw, "aiRequests", "ai_requests")),
    aiSpend: toNumber(pick(raw, "aiSpend", "ai_spend")),
    hunterCredits: toNumber(pick(raw, "hunterCredits", "hunter_credits")),
    monthlyRecurringRevenue: toNumber(pick(raw, "monthlyRecurringRevenue", "monthly_recurring_revenue")),
  };
}

export function mapStartup(raw = {}) {
  const eng = pick(raw, "engagement") || {};
  return {
    id: String(pick(raw, "id", "startupId", "startup_id") ?? ""),
    name: String(pick(raw, "name", "startupName", "startup_name") ?? "Unnamed Startup"),
    founder: String(pick(raw, "founder", "founderName", "founder_name") ?? "Unknown"),
    plan: String(pick(raw, "plan", "subscriptionPlan", "subscription_plan") ?? "Starter"),
    status: String(pick(raw, "status") ?? "Active"),
    lastActive: String(pick(raw, "lastActive", "last_active") ?? "Unknown"),
    monthlyRevenue: toNumber(pick(raw, "monthlyRevenue", "monthly_revenue")),
    aiSpend: toNumber(pick(raw, "aiSpend", "ai_spend")),
    hunterCredits: toNumber(pick(raw, "hunterCredits", "hunter_credits")),
    prospectsResearched: toNumber(pick(raw, "prospectsResearched", "prospects_researched")),
    emailDrafts: toNumber(pick(raw, "emailDrafts", "email_drafts")),
    activeUsers: toNumber(pick(raw, "activeUsers", "active_users"), 1),
    engagement: {
      createdIcp: Boolean(pick(eng, "createdIcp", "created_icp")),
      researchedProspects: Boolean(pick(eng, "researchedProspects", "researched_prospects")),
      discoveredDecisionMakers: Boolean(pick(eng, "discoveredDecisionMakers", "discovered_decision_makers")),
      generatedEmailDrafts: Boolean(pick(eng, "generatedEmailDrafts", "generated_email_drafts")),
      approvedAndSentEmails: Boolean(pick(eng, "approvedAndSentEmails", "approved_and_sent_emails")),
      recordedReplies: Boolean(pick(eng, "recordedReplies", "recorded_replies")),
      returnedToPlatform: Boolean(pick(eng, "returnedToPlatform", "returned_to_platform")),
    },
  };
}

export function mapUser(raw = {}) {
  return {
    ...raw,
    id: String(pick(raw, "id", "userId", "user_id") ?? ""),
    name: String(pick(raw, "name", "fullName", "full_name") ?? "Unknown User"),
    email: String(pick(raw, "email") ?? ""),
    startupId: String(pick(raw, "startupId", "startup_id") ?? ""),
    workspaceRole: String(pick(raw, "workspaceRole", "workspace_role") ?? "Workspace Owner"),
    registrationDate: String(pick(raw, "registrationDate", "registration_date") ?? ""),
    lastLogin: String(pick(raw, "lastLogin", "last_login") ?? ""),
    lastLoginDisplay: String(pick(raw, "lastLoginDisplay", "last_login_display", "lastLogin", "last_login") ?? "Unknown"),
    status: String(pick(raw, "status") ?? "Active"),
  };
}

export function mapUserActivity(raw = {}) {
  return {
    id: String(pick(raw, "id") ?? ""),
    founder: String(pick(raw, "founder", "founderName", "founder_name") ?? ""),
    startup: String(pick(raw, "startup", "startupName", "startup_name") ?? ""),
    sessions: toNumber(pick(raw, "sessions")),
    activeDays: toNumber(pick(raw, "activeDays", "active_days")),
    featuresUsed: toNumber(pick(raw, "featuresUsed", "features_used")),
    lastSeen: String(pick(raw, "lastSeen", "last_seen") ?? ""),
    mostUsedFeature: String(pick(raw, "mostUsedFeature", "most_used_feature") ?? ""),
  };
}

export function mapAiUsage(raw = {}) {
  return {
    id: String(pick(raw, "id") ?? ""),
    startup: String(pick(raw, "startup", "startupName", "startup_name") ?? ""),
    provider: String(pick(raw, "provider") ?? ""),
    requests: toNumber(pick(raw, "requests")),
    tokens: toNumber(pick(raw, "tokens")),
    cost: toNumber(pick(raw, "cost", "costUsd", "cost_usd")),
    failedRequests: toNumber(pick(raw, "failedRequests", "failed_requests")),
    budgetLimit: toNumber(pick(raw, "budgetLimit", "budget_limit")),
    period: String(pick(raw, "period") ?? "Last 30 days"),
  };
}

export function mapProspectActivity(raw = {}) {
  return {
    id: String(pick(raw, "id") ?? ""),
    startup: String(pick(raw, "startup", "startupName", "startup_name") ?? ""),
    researched: toNumber(pick(raw, "researched")),
    qualified: toNumber(pick(raw, "qualified")),
    decisionMakers: toNumber(pick(raw, "decisionMakers", "decision_makers")),
    buyingSignals: toNumber(pick(raw, "buyingSignals", "buying_signals")),
    engagementScore: toNumber(pick(raw, "engagementScore", "engagement_score")),
  };
}

export function mapEmailPlanLimits(raw = {}) {
  const source = raw && typeof raw === "object" && Object.keys(raw).length > 0 ? raw : DEFAULT_EMAIL_PLAN_LIMITS;
  const entries = Object.entries(source).map(([planKey, item]) => {
    const planName = String(pick(item, "plan", "name") ?? planKey);
    const fallback = DEFAULT_EMAIL_PLAN_LIMITS[planName] || DEFAULT_EMAIL_PLAN_LIMITS.Starter;
    return [
      planName,
      {
        plan: planName,
        prospects: toNumber(pick(item, "prospects", "prospectLimit", "prospect_limit"), fallback.prospects),
        qualified: toNumber(pick(item, "qualified", "qualifiedLeads", "qualified_leads"), fallback.qualified),
        initial: toNumber(pick(item, "initial", "initialEmails", "initial_emails"), fallback.initial),
        approvals: toNumber(pick(item, "approvals", "sampleApprovals", "sample_approvals"), fallback.approvals),
        automatedInitial: toNumber(
          pick(item, "automatedInitial", "automated_initial"),
          fallback.automatedInitial,
        ),
        followUp1: toNumber(pick(item, "followUp1", "follow_up_1"), fallback.followUp1),
        followUp2: toNumber(pick(item, "followUp2", "follow_up_2"), fallback.followUp2),
        total: toNumber(pick(item, "total", "totalAllowance", "total_allowance"), fallback.total),
      },
    ];
  });
  return Object.fromEntries(entries);
}

export function mapEmailCampaignBatch(raw = {}) {
  const completedCount = toNumber(pick(raw, "completedCount", "completed_count", "completed"));
  const pendingCount = toNumber(pick(raw, "pendingCount", "pending_count", "pending"));
  const failedCount = toNumber(pick(raw, "failedCount", "failed_count", "failed"));
  const batchSize = toNumber(
    pick(raw, "batchSize", "batch_size", "size"),
    completedCount + pendingCount + failedCount,
  );
  return {
    id: String(pick(raw, "id", "batchId", "batch_id") ?? ""),
    campaignId: String(pick(raw, "campaignId", "campaign_id") ?? ""),
    stage: String(pick(raw, "stage", "step", "batchType", "batch_type") ?? "Initial Outreach"),
    batchSize,
    scheduledAt: String(pick(raw, "scheduledAt", "scheduled_at", "scheduledTime", "scheduled_time") ?? "Not scheduled"),
    completedCount,
    pendingCount,
    failedCount,
    nextBatchAt: String(pick(raw, "nextBatchAt", "next_batch_at", "nextBatch", "next_batch") ?? "—"),
    status: normalizeCampaignStatus(pick(raw, "status")),
    failureReason: pick(raw, "failureReason", "failure_reason", "error") || null,
  };
}

export function mapEmailCampaignStats(raw = {}) {
  const drafts = toNumber(pick(raw, "drafts", "draftsGenerated", "drafts_generated"));
  const approved = toNumber(pick(raw, "approved", "approvedDrafts", "approved_drafts"));
  const initialSent = toNumber(pick(raw, "initialSent", "initial_sent"));
  const followUp1Sent = toNumber(pick(raw, "followUp1Sent", "follow_up_1_sent"));
  const followUp2Sent = toNumber(pick(raw, "followUp2Sent", "follow_up_2_sent"));
  const sent = toNumber(pick(raw, "sent", "totalSent", "total_sent"), initialSent + followUp1Sent + followUp2Sent);
  const bounced = toNumber(pick(raw, "bounced", "bouncedCount", "bounced_count"));
  const delivered = toNumber(pick(raw, "delivered", "deliveredCount", "delivered_count"), Math.max(0, sent - bounced));
  const complaints = toNumber(pick(raw, "complaints", "complaintCount", "complaint_count"));
  const unsubscribes = toNumber(pick(raw, "unsubscribes", "unsubscribeCount", "unsubscribe_count"));
  const replies = toNumber(pick(raw, "replies", "replyCount", "reply_count"));

  return {
    drafts,
    approved,
    initialSent,
    followUp1Sent,
    followUp2Sent,
    sent,
    delivered,
    bounced,
    complaints,
    unsubscribes,
    replies,
    deliveryRate: toPercent(delivered, sent),
    bounceRate: toPercent(bounced, sent),
    replyRate: toPercent(replies, delivered || sent),
  };
}

export function mapEmailCampaign(raw = {}, planLimitsMap = DEFAULT_EMAIL_PLAN_LIMITS) {
  const plan = String(pick(raw, "plan", "subscriptionPlan", "subscription_plan") ?? "Starter");
  const limits = planLimitsMap[plan] || planLimitsMap.Starter || DEFAULT_EMAIL_PLAN_LIMITS.Starter;
  const stats = mapEmailCampaignStats(pick(raw, "stats", "statistics") || raw);

  const totalAllowance = toNumber(
    pick(raw, "totalAllowance", "total_allowance", "allowance"),
    limits.total,
  );
  const usedCredits = toNumber(
    pick(raw, "usedCredits", "used_credits", "used"),
    stats.sent,
  );
  const remainingCredits = toNumber(
    pick(raw, "remainingCredits", "remaining_credits", "remaining"),
    Math.max(0, totalAllowance - usedCredits),
  );

  const requiredApprovals = toNumber(
    pick(raw, "requiredApprovals", "required_approvals", "sampleApprovalsRequired"),
    limits.approvals,
  );
  const approvedSamples = toNumber(
    pick(raw, "approvedSamples", "approved_samples"),
    Math.min(requiredApprovals, stats.approved),
  );
  const pendingSamples = toNumber(
    pick(raw, "pendingSamples", "pending_samples"),
    Math.max(0, requiredApprovals - approvedSamples),
  );

  const rawBatches = pick(raw, "batches") || [];
  const batches = Array.isArray(rawBatches) ? rawBatches.map(mapEmailCampaignBatch) : [];
  const nextScheduledBatch = batches.find((b) => b.status === "Scheduled" || b.status === "Active")?.nextBatchAt
    || String(pick(raw, "nextBatchAt", "next_batch_at") ?? "—");

  return {
    id: String(pick(raw, "id", "campaignId", "campaign_id") ?? ""),
    campaignName: String(pick(raw, "campaignName", "campaign_name", "name") ?? `${pick(raw, "startup", "startupName", "startup_name") || "Workspace"} Outreach`),
    startupId: String(pick(raw, "startupId", "startup_id") ?? "Not supplied"),
    startup: String(pick(raw, "startup", "startupName", "startup_name") ?? "Unknown Startup"),
    founder: String(pick(raw, "founder", "founderName", "founder_name") ?? "Unknown Founder"),
    plan,
    billingCycle: String(pick(raw, "billingCycle", "billing_cycle") ?? "Monthly"),
    billingPeriodLabel: String(pick(raw, "billingPeriodLabel", "billing_period_label") ?? "Current cycle"),
    status: normalizeCampaignStatus(pick(raw, "status")),
    statusReason: pick(raw, "statusReason", "status_reason") || null,
    campaignSettingsApproved: Boolean(pick(raw, "campaignSettingsApproved", "campaign_settings_approved")),
    settingsApprovedAt: pick(raw, "settingsApprovedAt", "settings_approved_at") || null,
    requiredApprovals,
    approvedSamples,
    pendingSamples,
    limits,
    totalAllowance,
    usedCredits,
    remainingCredits,
    utilizationPct: Math.min(100, toPercent(usedCredits, totalAllowance)),
    nextBatchAt: nextScheduledBatch,
    lastUpdatedAt: String(pick(raw, "lastUpdatedAt", "last_updated_at") ?? "Recently"),
    stats,
    // Flat aliases preserved for legacy EmailActivityPage callers & table sorting
    drafts: stats.drafts,
    approved: stats.approved,
    sent: stats.sent,
    bounced: stats.bounced,
    replies: stats.replies,
    batches,
  };
}

export function mapLegalDocument(raw = {}) {
  return {
    id: String(pick(raw, "id", "documentId", "document_id") ?? ""),
    code: String(pick(raw, "code", "documentCode", "document_code") ?? ""),
    categoryOrder: toNumber(pick(raw, "categoryOrder", "category_order"), 1),
    title: String(pick(raw, "title", "name") ?? "Untitled Legal Document"),
    latestVersion: String(pick(raw, "latestVersion", "latest_version", "version") ?? "v1.0"),
    sha256: String(pick(raw, "sha256", "documentHash", "document_hash") ?? ""),
    effectiveDate: String(pick(raw, "effectiveDate", "effective_date") ?? ""),
    publishedAt: String(pick(raw, "publishedAt", "published_at") ?? ""),
    summary: String(pick(raw, "summary", "description") ?? ""),
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
  };
}

export function mapDocumentVersion(raw = {}) {
  return {
    documentId: String(pick(raw, "documentId", "document_id", "id") ?? ""),
    title: String(pick(raw, "title", "name") ?? "Legal Document"),
    version: String(pick(raw, "version", "documentVersion", "document_version") ?? "v1.0"),
    sha256: String(pick(raw, "sha256", "documentHash", "document_hash") ?? ""),
    effectiveDate: String(pick(raw, "effectiveDate", "effective_date") ?? ""),
    publishedAt: String(pick(raw, "publishedAt", "published_at") ?? ""),
    immutableUrl: pick(raw, "immutableUrl", "immutable_url", "url") || null,
    summary: String(pick(raw, "summary") ?? ""),
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    isSamplePreview: Boolean(pick(raw, "isSamplePreview", "is_sample_preview") ?? !pick(raw, "immutableUrl", "immutable_url", "url")),
  };
}

export function mapDocumentAcceptanceLog(raw = {}, documentsById = {}) {
  const documentId = String(pick(raw, "documentId", "document_id") ?? "");
  const docMeta = documentsById[documentId] || null;
  const documentVersion = String(pick(raw, "documentVersion", "document_version") ?? "");
  const status = normalizeDocumentStatus(pick(raw, "status", "acceptanceStatus", "acceptance_status"));
  const sessionId = String(pick(raw, "sessionId", "session_id") ?? "");
  const ipAddress = String(pick(raw, "ipAddress", "ip_address") ?? "");
  const isLatestVersion = docMeta ? documentVersion === docMeta.latestVersion : true;

  return {
    id: String(pick(raw, "id", "recordId", "record_id") ?? ""),
    userId: String(pick(raw, "userId", "user_id") ?? ""),
    fullName: String(pick(raw, "fullName", "full_name", "name") ?? "Unknown User"),
    email: String(pick(raw, "email", "emailAddress", "email_address") ?? ""),
    startupId: String(pick(raw, "startupId", "startup_id") ?? ""),
    startupName: String(pick(raw, "startupName", "startup_name") ?? ""),
    documentId,
    documentTitle: String(pick(raw, "documentTitle", "document_title") ?? docMeta?.title ?? documentId),
    documentVersion,
    latestVersion: docMeta?.latestVersion || documentVersion,
    isLatestVersion,
    documentHash: String(pick(raw, "documentHash", "document_hash", "sha256") ?? ""),
    status,
    acceptanceMethod: String(pick(raw, "acceptanceMethod", "acceptance_method") ?? "Clickwrap – Agree & Continue"),
    userAgent: String(pick(raw, "userAgent", "user_agent") ?? ""),
    sessionId,
    maskedSessionId: maskSessionId(sessionId),
    ipAddress,
    maskedIpAddress: maskIpAddress(ipAddress),
    timestamp: String(pick(raw, "timestamp", "acceptanceTimestamp", "acceptance_timestamp") ?? ""),
    recordDate: String(pick(raw, "timestamp", "acceptanceTimestamp", "acceptance_timestamp") ?? "").slice(0, 10),
  };
}

export function mapLegalComplianceSummary(raw = null, { documents = [], founders = [], logs = [] } = {}) {
  const founderMatrix = founders.map((founder) => {
    const documentStates = documents.map((doc) => {
      const matchingLogs = logs.filter(
        (log) =>
          log.userId === founder.id &&
          (log.documentId === doc.id || (doc.aliases && doc.aliases.includes(log.documentId))),
      );
      const latestAccepted = matchingLogs.find(
        (log) => log.status === "Accepted" && log.documentVersion === doc.latestVersion,
      );
      const anyAccepted = matchingLogs.find((log) => log.status === "Accepted");
      const latestRecord = latestAccepted || anyAccepted || matchingLogs[0] || null;

      let state = "Not Accepted";
      if (latestAccepted) {
        state = "Accepted";
      } else if (anyAccepted) {
        state = "Outdated";
      } else if (latestRecord) {
        state = latestRecord.status;
      }

      return {
        documentId: doc.id,
        documentTitle: doc.title,
        latestVersion: doc.latestVersion,
        acceptedVersion: latestRecord?.documentVersion || "—",
        state,
        timestamp: latestRecord?.timestamp || "—",
        recordId: latestRecord?.id || null,
      };
    });

    const acceptedCurrentCount = documentStates.filter((s) => s.state === "Accepted").length;
    const allCurrentAccepted = documents.length > 0 && acceptedCurrentCount === documents.length;
    return {
      userId: founder.id,
      fullName: founder.name,
      email: founder.email,
      startupId: founder.startupId,
      startupName: founder.startupName || "Unassigned Workspace",
      acceptedCurrentCount,
      totalRequired: documents.length,
      allCurrentAccepted,
      documentStates,
    };
  });

  const registeredFounders = toNumber(
    pick(raw, "registeredFounders", "registered_founders"),
    founders.length,
  );
  const acceptedAllFour = toNumber(
    pick(raw, "acceptedAllFour", "accepted_all_four"),
    founderMatrix.filter((row) => row.allCurrentAccepted).length,
  );
  const pendingOrOutdated = toNumber(
    pick(raw, "pendingOrOutdated", "pending_or_outdated"),
    Math.max(0, registeredFounders - acceptedAllFour),
  );
  const totalRecords = toNumber(pick(raw, "totalRecords", "total_records"), logs.length);
  const acceptedRecords = toNumber(
    pick(raw, "acceptedRecords", "accepted_records"),
    logs.filter((l) => l.status === "Accepted").length,
  );
  const notAcceptedRecords = toNumber(
    pick(raw, "notAcceptedRecords", "not_accepted_records"),
    logs.filter((l) => l.status === "Not Accepted").length,
  );
  const outdatedRecords = toNumber(
    pick(raw, "outdatedRecords", "outdated_records"),
    logs.filter((l) => l.status === "Outdated").length,
  );

  return {
    registeredFounders,
    acceptedAllFour,
    pendingOrOutdated,
    totalRecords,
    acceptedRecords,
    notAcceptedRecords,
    outdatedRecords,
    founderMatrix,
  };
}

export function mapSubscription(raw = {}) {
  return {
    ...raw,
    id: String(pick(raw, "id") ?? ""),
    startupId: String(pick(raw, "startupId", "startup_id") ?? ""),
    startup: String(pick(raw, "startup", "startupName", "startup_name") ?? ""),
    plan: String(pick(raw, "plan") ?? "Starter"),
    status: String(pick(raw, "status") ?? "Active"),
    amount: toNumber(pick(raw, "amount", "amountUsd", "amount_usd")),
    startDate: String(pick(raw, "startDate", "start_date") ?? ""),
    expiryDate: String(pick(raw, "expiryDate", "expiry_date") ?? ""),
    nextDate: String(pick(raw, "nextDate", "next_date") ?? ""),
    payment: String(pick(raw, "payment", "paymentStatus", "payment_status") ?? "Paid"),
    entitlements: raw.entitlements || { seats: 1, monthlyAiRequests: 0, monthlyProspects: 0 },
    paymentHistory: Array.isArray(raw.paymentHistory) ? raw.paymentHistory : [],
  };
}

export function mapApiUsage(raw = {}) {
  return {
    id: String(pick(raw, "id") ?? ""),
    provider: String(pick(raw, "provider") ?? ""),
    category: String(pick(raw, "category") ?? ""),
    requests: toNumber(pick(raw, "requests")),
    failedRequests: toNumber(pick(raw, "failedRequests", "failed_requests")),
    units: String(pick(raw, "units") ?? ""),
    spend: toNumber(pick(raw, "spend", "spendUsd", "spend_usd")),
    budgetLimit: toNumber(pick(raw, "budgetLimit", "budget_limit")),
    status: String(pick(raw, "status") ?? "Connected"),
  };
}

export function mapAuditEvent(raw = {}) {
  return {
    id: String(pick(raw, "id") ?? ""),
    time: String(pick(raw, "time", "timestamp") ?? ""),
    actor: String(pick(raw, "actor") ?? "Admin"),
    event: String(pick(raw, "event", "action") ?? ""),
    area: String(pick(raw, "area", "module") ?? ""),
    level: String(pick(raw, "level", "severity") ?? "Info"),
  };
}

// Live projections preserve missing observations; no preview defaults apply.
export function mapOperatingTrend(days){
 return days.map(({day,recorded_cost_inr,units})=>({label:day,cost:recorded_cost_inr,units}));
}
export function mapRecordedFeatures(features){
 return Object.entries(features).map(([kind,usage])=>({feature:kind.replaceAll('_',' '),usage}));
}
