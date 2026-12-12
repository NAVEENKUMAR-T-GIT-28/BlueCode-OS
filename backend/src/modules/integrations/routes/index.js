import { Router } from "express";
import { db } from "../../../infrastructure/database/supabase.js";
import { requireAuth } from "../../../core/middleware/auth.js";
import { HttpError } from "../../../core/errors/HttpError.js";
import { ok, wrap } from "../../../shared/helpers.js";

import { mailConfig } from "../../../infrastructure/providers/gmail/client.js";
import { hunterConfigured, hunterLocked } from "../../../infrastructure/providers/hunter/client.js";
import { limits as discoveryLimits } from "../../prospects/services/discovery.js";
const r = Router();

r.get("/integrations/status", requireAuth, wrap(async (req, res) => {
  const connections = ok(await db.from("mailbox_connections").select("provider,connected,email,updated_at")
    .eq("startup_id", req.user.startupId).order("provider"));
  const config = mailConfig();
  const mailbox = config.mode === "GMAIL_API" && connections.find(row => row.provider === "google");
  res.json({
    ai: { configured: false, mode: "mock" },
    hunter: { centrallyManaged: true, maxCandidates: discoveryLimits.candidates, paid: discoveryLimits.paginate, locked: hunterLocked(), configured: hunterConfigured(), mode: hunterConfigured() ? "hunter" : "unconfigured" },
    email: { ...config, connected: Boolean(mailbox?.connected), email: mailbox?.email || null,
      trackingLocal: /^https?:\/\/(localhost|127\.0\.0\.1)(?:[:/]|$)/i.test(process.env.PUBLIC_TRACKING_URL || ''),
      trackingEnabled: Boolean(process.env.PUBLIC_TRACKING_URL) },
    payments: { configured: false, mode: "mock" },
    connections
  });
}));

// Explicitly reject provider-like legacy endpoints instead of pretending they succeeded.
r.all(["/hunter/*", "/email/*", "/payments/*"], requireAuth, (_req, _res, next) =>
  next(new HttpError(501, "This external integration is disabled; use the internal mock routes.", undefined, "EXTERNAL_INTEGRATION_DISABLED")));

export default r;
