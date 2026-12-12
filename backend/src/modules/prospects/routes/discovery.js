import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../../core/middleware/auth.js";
import { domainPattern } from "../../../infrastructure/providers/hunter/client.js";
import { parse, wrap } from "../../../shared/helpers.js";
import { discoverCompanies, findContacts } from "../services/discovery.js";

import { discoverFilters } from "./discoverFilters.js";

const router = Router();
const domain = z.string().trim().toLowerCase().regex(domainPattern, "Enter a company domain");
const search = z.object({
  domain: domain.optional(),
  filters: discoverFilters.optional(),
  limit: z.number().int().positive().max(20).optional(),
  offset: z.number().int().min(0).max(10000).default(0),
}).strict().refine(v => !(v.domain && v.filters), "Choose one search mode.");

router.post("/discover", requireAuth, wrap(async (req, res) => {
  const input = parse(search, req.body || {});
  res.json(await discoverCompanies(req.user.startupId, input));
}));

router.post("/contacts/find", requireAuth, wrap(async (req, res) => {
  const input = parse(z.object({ domain }), req.body);
  res.json(await findContacts(req.user.startupId, input.domain));
}));

export default router;
