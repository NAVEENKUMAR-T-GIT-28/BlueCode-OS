import { Router } from "express";
import { db } from "../../../infrastructure/database/supabase.js";
import { requireAuth } from "../../../core/middleware/auth.js";
import { wrap, ok, HttpError } from "../../../shared/helpers.js";

const r = Router();

const count = async (q) => {
  const { count: c, error } = await q;
  if (error) throw error;
  return c ?? 0;
};

r.get("/dashboard", requireAuth, wrap(async (req, res) => {
  const sid = req.user.startupId;
  const P = () => db.from("prospects").select("id", { count: "exact", head: true }).eq("startup_id", sid);
  const [total, hot, high, medium, low, contacted, interested, followUpsDue, messagesReady] = await Promise.all([
    count(P()), count(P().eq("priority", "Hot")), count(P().eq("priority", "High")),
    count(P().eq("priority", "Medium")), count(P().eq("priority", "Low")),
    count(P().eq("pipeline_status", "Contacted")), count(P().eq("pipeline_status", "Interested")),
    count(db.from("follow_ups").select("id", { count: "exact", head: true })
      .eq("startup_id", sid).eq("status", "pending").lte("due_at", new Date().toISOString())),
    count(db.from("outreach").select("id", { count: "exact", head: true }).eq("startup_id", sid).eq("status", "draft"))
  ]);
  const activities = ok(await db.from("activities").select("*").eq("startup_id", sid)
    .order("created_at", { ascending: false }).limit(10));
  res.json({ counts: { total, hot, high, medium, low, contacted, interested, followUpsDue, messagesReady }, activities });
}));

r.get("/activities", requireAuth, wrap(async (req, res) => {
  const limit = Math.min(100, parseInt(req.query.limit) || 25);
  res.json({ activities: ok(await db.from("activities").select("*").eq("startup_id", req.user.startupId)
    .order("created_at", { ascending: false }).limit(limit)) });
}));

r.get("/follow-ups", requireAuth, wrap(async (req, res) => {
  let q = db.from("follow_ups").select("*, outreach(id, subject, prospect_id)")
    .eq("startup_id", req.user.startupId).eq("outreach.startup_id",req.user.startupId).order("due_at", { ascending: true, nullsFirst: false });
  if (req.query.status) q = q.eq("status", String(req.query.status));
  res.json({ followUps: ok(await q) });
}));

// Update or delete a scheduled follow-up record. These are records only; no message is sent.
r.patch("/follow-ups/:id", requireAuth, wrap(async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Invalid follow-up id");
  const allowed = new Set(["pending", "recorded", "sent", "cancelled"]);
  const patch = {};
  if (req.body.status !== undefined) {
    if (!allowed.has(req.body.status)) throw new HttpError(400, "Invalid follow-up status");
    patch.status = req.body.status;
    patch.completed_at = ["recorded", "sent"].includes(req.body.status) ? new Date().toISOString() : null;
  }
  if (req.body.due_at !== undefined) {
    if (req.body.due_at !== null && Number.isNaN(Date.parse(req.body.due_at))) throw new HttpError(400, "Invalid due_at");
    patch.due_at = req.body.due_at;
  }
  if (req.body.subject !== undefined) patch.subject = String(req.body.subject).slice(0, 300);
  if (req.body.body !== undefined) patch.body = String(req.body.body).slice(0, 10000);
  if (!Object.keys(patch).length) throw new HttpError(400, "Provide at least one field to update");
  const { data, error } = await db.from("follow_ups").update(patch)
    .eq("id", id).eq("startup_id", req.user.startupId).select().maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, "Follow-up not found", undefined, "RESOURCE_NOT_FOUND");
  res.json({ followUp: data });
}));

r.delete("/follow-ups/:id", requireAuth, wrap(async (req, res) => {
  const id = String(req.params.id);
  const { data, error } = await db.from("follow_ups").delete()
    .eq("id", id).eq("startup_id", req.user.startupId).select("id").maybeSingle();
  if (error) throw error;
  res.json({ deleted: !!data });
}));

// Usage vs plan limits (tracked only; not enforced in this MVP)
r.get("/usage", requireAuth, wrap(async (req, res) => {
  const sid = req.user.startupId;
  const sub = ok(await db.from("subscriptions").select("*, plans(code,name,price_inr,max_users,max_icps,max_prospects,max_qualified_leads,max_dm_searches,max_initial_emails,max_first_follow_ups,max_second_follow_ups,max_emails,duration_days,monthly_template_approvals)").eq("startup_id", sid)
    .order("created_at", { ascending: false }).limit(1).maybeSingle());
  const totals=ok(await db.rpc("founder_usage",{p_startup:sid,p_since:sub?.started_at??new Date(0).toISOString(),p_until:null}));
  const used=Object.fromEntries(totals.map(row=>[row.kind,Number(row.units)]));
  res.json({ subscription: sub, used });
}));

export default r;
