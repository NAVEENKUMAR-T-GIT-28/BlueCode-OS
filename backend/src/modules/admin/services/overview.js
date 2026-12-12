import { db } from '../../../infrastructure/database/supabase.js';
import { mapDatabaseError } from '../../../shared/helpers.js';

const requireData = ({ data, error }) => {
  if (error) throw mapDatabaseError(error, 'Could not load administrator overview');
  return data || [];
};
const cap = 10000;
const n = (value) => Number(value || 0);
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const timeAgo = (iso) => {
  if (!iso) return 'Never';
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (minutes < 60) return minutes < 2 ? 'Just now' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
};
const title = (text) => String(text || '').replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const isoDay = (iso) => new Date(iso).toISOString().slice(0, 10);

export async function getAdminOverview() {
  const queries = await Promise.all([
    db.from('startups').select('id,company_name,product,status,created_at'),
    db.from('users').select('id,startup_id,name,email,role,last_login_at,created_at'),
    db.from('subscriptions').select('id,startup_id,plan_code,status,started_at,ends_at,created_at').order('created_at', { ascending: false }).limit(cap),
    db.from('plans').select('code,name,price_inr'),
    db.from('icps').select('id,startup_id,is_approved'),
    db.from('prospects').select('id,startup_id,icp_fit_score,pipeline_status,created_at').order('created_at', { ascending: false }).limit(cap),
    db.from('decision_makers').select('id,startup_id,prospect_id,created_at').limit(cap),
    db.from('prospect_signals').select('id,startup_id,prospect_id,signal_type,created_at').limit(cap),
    db.from('outreach').select('id,startup_id,status,created_at,sent_at').order('created_at', { ascending: false }).limit(cap),
    db.from('outreach_replies').select('id,startup_id,received_at').limit(cap),
    db.from('email_events').select('id,startup_id,event_type,occurred_at').limit(cap),
    db.from('usage_events').select('id,startup_id,kind,units,cost_inr,created_at').order('created_at', { ascending: false }).limit(cap),
    db.from('activities').select('id,startup_id,user_id,title,detail,kind,created_at').order('created_at', { ascending: false }).limit(cap),
    db.from('audit_events').select('id,startup_id,user_id,action,meta,created_at').order('created_at', { ascending: false }).limit(500),
    db.from('admin_audit_events').select('id,admin_user_id,action,resource_type,resource_id,details,created_at').order('created_at', { ascending: false }).limit(500),
  ]);
  const [startups, users, subscriptions, plans, icps, prospects, decisionMakers, signals, outreach, replies, emailEvents, usage, activities, founderAudit, adminAudit] = queries.map(requireData);
  const byStartup = (rows) => {
    const map = new Map();
    for (const row of rows) {
      const list = map.get(row.startup_id) || [];
      list.push(row);
      map.set(row.startup_id, list);
    }
    return map;
  };
  const usersByStartup = byStartup(users);
  const subsByStartup = byStartup(subscriptions);
  const prospectsByStartup = byStartup(prospects);
  const dmsByStartup = byStartup(decisionMakers);
  const signalsByStartup = byStartup(signals);
  const outreachByStartup = byStartup(outreach);
  const repliesByStartup = byStartup(replies);
  const emailEventsByStartup = byStartup(emailEvents);
  const usageByStartup = byStartup(usage);
  const activitiesByStartup = byStartup(activities);
  const planByCode = new Map(plans.map((plan) => [plan.code, plan]));
  const icpsByStartup = byStartup(icps);
  const latestSubscription = (startupId) => subsByStartup.get(startupId)?.[0] || null;
  const latestActivityAt = (startupId) => activitiesByStartup.get(startupId)?.[0]?.created_at || null;
  const workflowLabels = {
    ai_prospect: 'Prospect research', dm_search: 'Decision-maker discovery',
    email_draft: 'Email drafts', ai_evaluation: 'AI evaluation', email_sent: 'Email activity', follow_up: 'Follow-ups',
  };

  const startupRows = startups.map((startup) => {
    const founders = usersByStartup.get(startup.id) || [];
    const events = usageByStartup.get(startup.id) || [];
    const prospectRows = prospectsByStartup.get(startup.id) || [];
    const signalRows = signalsByStartup.get(startup.id) || [];
    const outreachRows = outreachByStartup.get(startup.id) || [];
    const sub = latestSubscription(startup.id);
    const plan = sub ? planByCode.get(sub.plan_code) : null;
    const company = startup.company_name || 'Unnamed startup';
    const founder = founders.find((user) => user.role === 'owner') || founders[0];
    const lastSeen = founders.map((user) => user.last_login_at).filter(Boolean).sort().at(-1) || latestActivityAt(startup.id);
    const spend = events.reduce((sum, event) => sum + n(event.cost_inr), 0);
    const actions = new Set((activitiesByStartup.get(startup.id) || []).map((item) => item.kind));
    const engagement = {
      createdIcp: (icpsByStartup.get(startup.id) || []).length > 0, researchedProspects: prospectRows.length > 0, discoveredDecisionMakers: (dmsByStartup.get(startup.id) || []).length > 0,
      generatedEmailDrafts: outreachRows.length > 0, approvedAndSentEmails: outreachRows.some((item) => ['approved', 'sent', 'replied'].includes(item.status)),
      recordedReplies: (repliesByStartup.get(startup.id) || []).length > 0, returnedToPlatform: Boolean(lastSeen && Date.now() - Date.parse(lastSeen) < 30 * 86400000),
    };
    return {
      id: startup.id, name: company, founder: founder?.name || founder?.email || '—', founderEmail: founder?.email || '',
      plan: plan?.name || sub?.plan_code || 'No plan',
      status: startup.status === 'active' ? (sub?.status === 'trialing' ? 'Trial' : 'Active') : title(startup.status),
      platformStatus: startup.status, lastActive: timeAgo(lastSeen), lastActiveAt: lastSeen,
      monthlyRevenue: sub?.status === 'active' ? n(plan?.price_inr) : 0,
      aiSpend: spend,
      hunterCredits: events.filter((event) => event.kind === 'dm_search').reduce((sum, event) => sum + n(event.units), 0),
      prospectsResearched: prospectRows.length, emailDrafts: outreachRows.length, activeUsers: founders.length,
      engagement,
      subscriptionId: sub?.id || null, subscriptionStatus: sub?.status || 'none', subscriptionEndsAt: sub?.ends_at || null,
    };
  });

  const userActivity = startupRows.map((startup) => {
    const rows = activitiesByStartup.get(startup.id) || [];
    const frequency = new Map();
    for (const row of rows) frequency.set(row.kind, (frequency.get(row.kind) || 0) + 1);
    const mostUsed = [...frequency.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return {
      id: startup.id, founder: startup.founder, startup: startup.name, activityCount: rows.length,
      activeDays: new Set(rows.map((row) => isoDay(row.created_at))).size,
      featuresUsed: frequency.size, lastSeen: timeAgo(startup.lastActiveAt),
      mostUsedFeature: workflowLabels[mostUsed] || title(mostUsed) || 'No recorded activity',
    };
  });
  const aiUsage = startupRows.map((startup) => {
    const rows = usageByStartup.get(startup.id) || [];
    const aiRows = rows.filter((row) => ['ai_prospect', 'email_draft', 'ai_evaluation'].includes(row.kind));
    return { id: startup.id, startup: startup.name, provider: 'Internal workflow', requests: aiRows.length,
      units: aiRows.reduce((sum, row) => sum + n(row.units), 0), cost: aiRows.reduce((sum, row) => sum + n(row.cost_inr), 0), period: 'Recorded database usage' };
  });
  const prospectActivity = startupRows.map((startup) => {
    const rows = prospectsByStartup.get(startup.id) || [];
    const signalsForStartup = signalsByStartup.get(startup.id) || [];
    return { id: startup.id, startup: startup.name, researched: rows.length,
      qualified: rows.filter((row) => n(row.icp_fit_score) >= 70).length,
      decisionMakers: (dmsByStartup.get(startup.id) || []).length,
      buyingSignals: signalsForStartup.filter((row) => row.signal_type === 'buying_signal').length,
      engagementScore: Math.round(Object.values(startup.engagement).filter(Boolean).length / 7 * 100) };
  });
  const emailActivity = startupRows.map((startup) => {
    const rows = outreachByStartup.get(startup.id) || [];
    const events = emailEventsByStartup.get(startup.id) || [];
    return { id: startup.id, startup: startup.name, drafts: rows.length,
      approved: rows.filter((row) => ['approved', 'sent', 'replied'].includes(row.status)).length,
      sent: rows.filter((row) => Boolean(row.sent_at) || ['sent', 'replied'].includes(row.status)).length,
      bounced: events.filter((event) => event.event_type === 'bounce').length,
      replies: (repliesByStartup.get(startup.id) || []).length };
  });
  const subscriptionRows = startupRows.map((startup) => ({
    id: startup.subscriptionId || startup.id, startup: startup.name, plan: startup.plan,
    subscriptionId: startup.subscriptionId,
    status: ({ trialing: 'Trial', active: 'Active', expired: 'Past due', cancelled: 'Cancelled' })[startup.subscriptionStatus] || 'None',
    statusValue: startup.subscriptionStatus, amount: startup.monthlyRevenue,
    nextDate: startup.subscriptionEndsAt ? new Date(startup.subscriptionEndsAt).toLocaleDateString() : '—',
    payment: startup.subscriptionStatus === 'trialing' ? 'Trial' : title(startup.subscriptionStatus),
  }));
  const usageKinds = new Map();
  for (const item of usage) {
    const current = usageKinds.get(item.kind) || { requests: 0, units: 0, spend: 0 };
    current.requests += 1; current.units += n(item.units); current.spend += n(item.cost_inr);
    usageKinds.set(item.kind, current);
  }
  const apiUsage = [...usageKinds.entries()].map(([kind, values]) => ({
    id: kind, provider: workflowLabels[kind] || title(kind), category: 'Internal workflow',
    requests: values.requests, units: `${values.units} units`, spend: values.spend, status: 'Database tracked',
  }));
  const featureUsage = [...usageKinds.entries()].map(([kind, values], index) => ({
    feature: workflowLabels[kind] || title(kind), usage: values.requests, fill: `var(--chart-${index % 5 + 1})`,
  }));

  const recentFounderEvents = activities.slice(0, 100).map((event) => ({
    id: `activity-${event.id}`, time: event.created_at, actor: users.find((user) => user.id === event.user_id)?.name || 'Founder',
    event: event.title, area: title(event.kind), level: 'Info', startup: startups.find((item) => item.id === event.startup_id)?.company_name || 'Workspace',
  }));
  const adminEvents = adminAudit.map((event) => ({
    id: `admin-${event.id}`, time: event.created_at, actor: 'Super Admin', event: title(event.action),
    area: event.resource_type || 'Administration', level: 'Info', startup: event.resource_id || '',
  }));
  const auditEvents = [...adminEvents, ...founderAudit.map((event) => ({
    id: `founder-audit-${event.id}`, time: event.created_at,
    actor: users.find((user) => user.id === event.user_id)?.name || 'System',
    event: title(event.action), area: title(event.meta?.area || 'Founder activity'), level: 'Info',
    startup: startups.find((item) => item.id === event.startup_id)?.company_name || '',
  }))].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 500);

  const makeTrend = (days) => {
    const firstDay = startOfDay(new Date(Date.now() - (days - 1) * 86400000));
    const bucket = new Map();
    for (let i = 0; i < days; i++) {
      const date = new Date(firstDay + i * 86400000);
      const key = date.toISOString().slice(0, 10);
      bucket.set(key, { label: days === 7 ? date.toLocaleDateString(undefined, { weekday: 'short' }) : date.toLocaleDateString(undefined, { month: 'short', day: days > 30 ? undefined : 'numeric' }), aiSpend: 0, requests: 0, prospects: 0 });
    }
    for (const event of usage) {
      const key = isoDay(event.created_at); const item = bucket.get(key);
      if (item) {
        item.requests += 1;
        if (['ai_prospect', 'email_draft', 'ai_evaluation'].includes(event.kind)) item.aiSpend += n(event.cost_inr);
      }
    }
    for (const prospect of prospects) { const item = bucket.get(isoDay(prospect.created_at)); if (item) item.prospects += 1; }
    const values = [...bucket.values()];
    if (days === 30 || days === 90) {
      const step = days === 30 ? 7 : 30;
      const grouped = [];
      for (let i = 0; i < values.length; i += step) {
        const rows = values.slice(i, i + step);
        grouped.push({ label: rows[0]?.label || '', aiSpend: rows.reduce((sum, row) => sum + row.aiSpend, 0), requests: rows.reduce((sum, row) => sum + row.requests, 0), prospects: rows.reduce((sum, row) => sum + row.prospects, 0) });
      }
      return grouped;
    }
    return values;
  };
  const trialCount = subscriptions.filter((item) => item.status === 'trialing').length;
  const activeSubs = subscriptions.filter((item) => item.status === 'active');
  const summary = {
    registeredStartups: startups.length,
    activeStartups: startups.filter((item) => item.status === 'active').length,
    prospectsResearched: prospects.length,
    emailDraftsGenerated: outreach.length,
    aiRequests: usage.filter((item) => ['ai_prospect', 'email_draft', 'ai_evaluation'].includes(item.kind)).length,
    aiSpend: aiUsage.reduce((sum, item) => sum + item.cost, 0),
    hunterCredits: usage.filter((item) => item.kind === 'dm_search').reduce((sum, item) => sum + n(item.units), 0),
    monthlyRecurringRevenue: activeSubs.reduce((sum, item) => sum + n(planByCode.get(item.plan_code)?.price_inr), 0),
    activeSubscriptions: activeSubs.length, trials: trialCount,
  };

  return {
    dashboardSummary: summary,
    startups: startupRows,
    userActivity: userActivity.sort((a, b) => Date.parse(startupRows.find((s) => s.id === b.id)?.lastActiveAt || 0) - Date.parse(startupRows.find((s) => s.id === a.id)?.lastActiveAt || 0)),
    aiUsage, prospectActivity, emailActivity, subscriptions: subscriptionRows, apiUsage,
    auditEvents, trendByRange: { '7d': makeTrend(7), '30d': makeTrend(30), '90d': makeTrend(90) }, featureUsage,
    meta: { source: 'database', generatedAt: new Date().toISOString(), cappedAt: cap },
  };
}
