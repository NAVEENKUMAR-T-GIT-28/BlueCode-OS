import { Router } from "express";
import { z } from "zod";
import { db } from "../../../infrastructure/database/supabase.js";
import { requireAuth } from "../../../core/middleware/auth.js";
import { HttpError } from "../../../core/errors/HttpError.js";
import { ok, parse, wrap } from "../../../shared/helpers.js";
import { prospectToUi } from "../../workspace/shared/workspaceMap.js";

const r = Router();
r.use(requireAuth);

const domainSchema = z.object({ domain: z.string().trim().toLowerCase().max(253).optional() });
const providers = z.enum(["google", "microsoft"]);

r.get("/integrations/status", wrap(async (req, res) => {
  const connections = ok(await db.from("mailbox_connections").select("provider,connected,email,updated_at")
    .eq("startup_id", req.user.startupId).order("provider"));
  res.json({
    ai: { configured: false, mode: "mock" },
    hunter: { centrallyManaged: true, configured: false, mode: "database sample records" },
    email: { configured: false, mode: "mock" },
    payments: { configured: false, mode: "mock" },
    connections
  });
}));

// Internal data-backed stand-ins for provider calls. These routes do not contact external services.
r.post("/discover", wrap(async (req, res) => {
  const { domain } = parse(domainSchema, req.body || {});
  let query = db.from("prospects").select("*, prospect_signals(*), decision_makers(*)")
    .eq("startup_id", req.user.startupId).order("sort_order", { ascending: true }).limit(100);
  if (domain) query = query.eq("domain", domain);
  const rows = ok(await query);
  res.json({ companies: rows.map(prospectToUi), source: "database-mock" });
}));

r.post("/contacts/find", wrap(async (req, res) => {
  const { domain } = parse(domainSchema.extend({ domain: z.string().trim().toLowerCase().min(1).max(253) }), req.body || {});
  const prospects = ok(await db.from("prospects").select("id")
    .eq("startup_id", req.user.startupId).eq("domain", domain));
  if (!prospects.length) return res.json({ contacts: [], source: "database-mock" });
  const contacts = ok(await db.from("decision_makers").select("name,position,email,confidence,verification,provenance,prospect_id")
    .eq("startup_id", req.user.startupId).in("prospect_id", prospects.map((item) => item.id))
    .order("is_primary", { ascending: false }));
  res.json({ contacts: contacts.map((item) => ({
    name: item.name, position: item.position, email: item.email,
    confidence: item.confidence ?? item.verification ?? null,
    source: item.provenance || "database mock"
  })), source: "database-mock" });
}));

r.post("/ai/draft", wrap(async (req, res) => {
  const { prospectId } = parse(z.object({ prospectId: z.union([z.string().min(1).max(100), z.number()]) }), req.body || {});
  const identifier = String(prospectId);
  let query = db.from("prospects").select("*, prospect_signals(*), decision_makers(*)")
    .eq("startup_id", req.user.startupId);
  query = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(identifier)
    ? query.eq("id", identifier)
    : query.eq("client_ref", identifier);
  const prospect = ok(await query.maybeSingle());
  if (!prospect) throw new HttpError(404, "Prospect not found in this workspace", undefined, "RESOURCE_NOT_FOUND");
  const startup = ok(await db.from("startups").select("company_name,product,ui")
    .eq("id", req.user.startupId).single());
  const person = prospectToUi(prospect).person || "there";
  const companyName = startup.company_name || "our company";
  const product = startup.product || "our product and service";
  const subject = `A question about ${prospect.industry || "your team's workflows"} at ${prospect.company}`;
  const body = `Hi ${person.split(/\s+/)[0]},\n\nI’m reaching out to explore whether our work at ${companyName} may be relevant to your team at ${prospect.company}.\n\nAt ${companyName}, we provide ${product}. I don’t want to assume this is an active priority, so I wanted to ask whether improving ${prospect.industry || "your current workflows"} is something your team is exploring.\n\nWould you be open to a short discovery conversation? If this is not relevant right now, no problem at all.\n\nBest regards,\n${startup.ui?.profile?.founderName || "Founder"}`;
  res.json({ subject, body, provider: "mock", source: "database-mock" });
}));

r.get("/mail/status", wrap(async (req, res) => {
  const connections = ok(await db.from("mailbox_connections").select("provider,connected,email,updated_at")
    .eq("startup_id", req.user.startupId).order("provider"));
  res.json({ connections, mode: "mock" });
}));

r.get("/mail/oauth/:provider/start", wrap(async (req, res) => {
  const provider = parse(providers, req.params.provider);
  res.json({ mock: true, connected: false, provider, message: "Mailbox authorization is disabled. No external service was contacted." });
}));

r.delete("/mail/:provider", wrap(async (req, res) => {
  const provider = parse(providers, req.params.provider);
  const connection = ok(await db.from("mailbox_connections").update({ connected: false, email: null, updated_at: new Date().toISOString() })
    .eq("startup_id", req.user.startupId).eq("provider", provider).select().maybeSingle());
  if (!connection) throw new HttpError(404, "Mailbox connection not found", undefined, "RESOURCE_NOT_FOUND");
  res.json({ connection, mode: "mock" });
}));

r.post("/mail/send", wrap(async (req, res) => {
  const input = parse(z.object({
    provider: providers,
    to: z.string().trim().email().max(254),
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(10000),
    confirm: z.literal(true)
  }), req.body || {});
  const event = ok(await db.from("mock_mail_events").insert({
    startup_id: req.user.startupId, user_id: req.user.id, provider: input.provider,
    recipient: input.to.toLowerCase(), subject: input.subject, body: input.body, status: "recorded"
  }).select("id,status,created_at").single());
  res.status(201).json({ mock: true, sent: false, message: "Mock email activity recorded. No message was sent.", event });
}));

// Explicitly reject provider-like legacy endpoints instead of pretending they succeeded.
r.all(["/hunter/*", "/email/*", "/payments/*"], (_req, _res, next) =>
  next(new HttpError(501, "This external integration is disabled; use the internal mock routes.", undefined, "EXTERNAL_INTEGRATION_DISABLED")));

export default r;
