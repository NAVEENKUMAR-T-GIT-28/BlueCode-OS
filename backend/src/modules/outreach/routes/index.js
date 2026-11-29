import { Router } from "express";
import { z } from "zod";
import { db } from "../../../infrastructure/database/supabase.js";
import { requireAuth } from "../../../core/middleware/auth.js";
import { wrap, parse, ok, HttpError, findOwned, uuidParams, uuid, logActivity, recordUsage } from "../../../shared/helpers.js";

import delivery from "./delivery.js";
import tracking from "./tracking.js";

const r = Router();
r.use("/track", tracking);
r.use(requireAuth);
r.use(delivery);
r.param("id", (req, res, next) => uuidParams("id")(req, res, next));

const str = (n) => z.string().trim().max(n).nullable().optional();

r.post("/campaign-templates", wrap(async (req,res) => {
  const {subject,body} = parse(z.object({subject:z.string().trim().min(1).max(200),
    body:z.string().trim().max(4000).refine(value=>value.includes("{{evidence}}"),"Include {{evidence}} in the body.")}),req.body);
  const result = await db.rpc("approve_campaign_template",{sid:req.user.startupId,founder:req.user.id,title:subject,content:body});
  if (result.error?.message === "allowance exhausted") throw new HttpError(429,"Monthly campaign approval allowance reached or not configured.");
  res.json({id:ok(result)});
}));
const draftStatuses = ["draft", "drafted", "DRAFTED", "needs review"];
const details = "*, prospects(company,decision_makers(id,name,email,is_primary)), outreach_replies(*), follow_ups(*), mail_messages(id,recipient,subject,links,submission,created_at,thread_id,mail_observations(event_key,kind,excerpt,observed_at))";

r.get("/", wrap(async (req, res) => {
  const { limit, offset, prospect_id, status } = parse(z.object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1000000).default(0),
    prospect_id: uuid.optional(), status: z.string().max(80).optional()
  }), req.query);
  let q = db.from("outreach").select("id,subject,status,prospects(company)", { count: "exact" })
    .eq("startup_id", req.user.startupId);
  if (prospect_id) q = q.eq("prospect_id", prospect_id);
  if (status) q = q.eq("status", status);
  const result = await q.order("created_at", { ascending: false }).order("id").range(offset, offset + limit - 1);
  const outreach = ok(result).map(({ prospects, ...row }) => ({ ...row, company: prospects?.company || "" }));
  res.json({ outreach, limit, offset, total: result.count });
}));

r.get("/:id", wrap(async (req, res) => {
  res.json({ outreach: await findOwned("outreach", req.params.id, req.user.startupId, details) });
}));

const createSchema = z.object({
  prospect_id: uuid, decision_maker_id: uuid.nullable().optional(),
  subject: z.string().trim().max(300).default(""), body: z.string().max(10000).default(""),
  draft_provider: str(50), draft_model: str(100)
});
r.post("/", wrap(async (req, res) => {
  const d = parse(createSchema, req.body);
  const prospect = await findOwned("prospects", d.prospect_id, req.user.startupId, "id,company");
  if (d.decision_maker_id) {
    const contact = await findOwned("decision_makers", d.decision_maker_id, req.user.startupId, "id,prospect_id");
    if (contact.prospect_id !== prospect.id) throw new HttpError(400, "Decision maker must belong to the selected prospect");
  }
  const row = ok(await db.from("outreach").insert({
    ...d, startup_id: req.user.startupId,
    draft_generated_at: d.draft_provider ? new Date().toISOString() : null
  }).select().single());
  if (d.draft_provider) recordUsage(req.user.startupId, req.user.id, "email_draft");
  logActivity(req.user.startupId, req.user.id, "Outreach draft created", prospect.company, "mail", prospect.id);
  res.status(201).json({ outreach: row });
}));

async function updateDraft(req, changes) {
  let q = db.from("outreach").update(changes).eq("id", req.params.id)
    .eq("startup_id", req.user.startupId).in("status", draftStatuses);
  if (changes.status === "approved") q = q.neq("subject", "").neq("body", "");
  const row = ok(await q.select().maybeSingle());
  if (!row) {
    await findOwned("outreach", req.params.id, req.user.startupId, "id");
    throw new HttpError(409, "Only drafts can be changed. Approval requires a subject and body.");
  }
  return row;
}

r.patch("/:id", wrap(async (req, res) => {
  const changes = parse(z.object({ subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(10000) }).partial().strict()
    .refine(value => Object.keys(value).length > 0, "Provide a subject or body."), req.body);
  res.json({ outreach: await updateDraft(req, changes) });
}));

r.post("/ai/generate/:id", wrap(async (req, res) => {
  res.json({ outreach: await updateDraft(req, {
    subject: "BlueCode OS email delivery check",
    body: "Hello,\n\nThis is a test message from BlueCode OS. Please open http://google.com/ to check link tracking, or reply to confirm receipt.\n\nThank you!",
    draft_provider: "mock", draft_generated_at: new Date().toISOString()
  }) });
}));

r.post("/:id/approve", wrap(async (req, res) => {
  const row = await updateDraft(req, { status: "approved", approved_at: new Date().toISOString() });
  res.json({ outreach: row });
}));

export default r;
