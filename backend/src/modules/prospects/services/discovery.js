import { db } from "../../../infrastructure/database/supabase.js";
import { ok, HttpError } from "../../../shared/helpers.js";
import { domainPattern, requestHunter, requireHunterAccess } from "../../../infrastructure/providers/hunter/client.js";
import { evaluate, selectContact } from "./scoring.js";
import { prospectToUi } from "../../workspace/shared/workspaceMap.js";

// Deployment mode and provider entitlement are independent; raising volume is opt-in.
export const limits = process.env.HUNTER_SEARCH_PROFILE === "paid"
  ? { candidates: 20, companies: 10, contacts: 10, paginate: true }
  : { candidates: 3, companies: 3, contacts: 2, paginate: false };

async function context(sid) {
  requireHunterAccess();
  const icp = ok(await db.from("icps").select("*").eq("startup_id",sid).eq("is_approved",true).maybeSingle());
  if (!icp) throw new HttpError(409,"Approve an ICP before searching.");
  return icp;
}
async function lookup(sid, domain, limit = 1, filters = {}) {
  const blocked = ok(await db.from("hunter_suppressions").select("domain").eq("domain",domain).maybeSingle());
  if (blocked) throw new HttpError(451,"This domain is suppressed.");
  try {
    const data = await requestHunter(sid,"domain-search",{domain,limit:String(limit),...filters});
    if (data.domain === null && Array.isArray(data.emails) && !data.emails.length) return null;
    if (data.domain?.toLowerCase() !== domain || !Array.isArray(data.emails)) throw new HttpError(502,"Unexpected domain response.");
    return data;
  } catch (error) {
    if (error.status === 451) ok(await db.rpc("hunter_suppress",{p_domain:domain}));
    throw error;
  }
}
async function persist(sid, icp, company, contact = null) {
  const {data,error} = await db.rpc("hunter_save",{p_sid:sid,p_icp:icp.id,p_company:company,p_contact:contact});
  if (error?.message === "allowance exhausted") throw new HttpError(429,"Subscription allowance reached for this billing cycle.");
  if (error?.message === "search no longer eligible") throw new HttpError(409,"Search eligibility changed. Refresh your workspace.");
  if (error) throw new HttpError(502,"Hunter returned a result but its save could not be confirmed. Review the recorded request and workspace before repeating the search.");
  return data;
}

export async function discoverCompanies(sid, { domain, offset, filters, limit = limits.candidates }) {
  const icp = await context(sid);
  const query = [icp.industries.join(", "),icp.geography,icp.company_size,icp.exclusions && "Exclude " + icp.exclusions].filter(Boolean).join(". ");
  if (!domain && !filters && !query) throw new HttpError(400,"Add search criteria to your ICP.");
  if (!domain && offset && !limits.paginate) throw new HttpError(400,"Additional search pages are disabled for the free Hunter profile.");
  if (limit > limits.candidates) throw new HttpError(400, "Result limit exceeds your search profile.");
  if (!limits.paginate && filters && ["technology","similar_to","year_founded","funding"].some(key => key in filters)) throw new HttpError(400,"These filters require a paid Hunter profile.");
  const rows = domain ? [await lookup(sid,domain)] : await requestHunter(sid,"discover",{}, {...(filters || {query}),limit,...(offset ? {offset} : {})});
  if (!Array.isArray(rows)) throw new HttpError(502,"Unexpected Hunter discovery response.");
  const unique = new Map();
  for (const row of rows.slice(0,limit)) {
    if (typeof row?.domain !== "string" || !domainPattern.test(row.domain)) continue;
    const candidate = evaluate(row,icp);
    if (candidate) unique.set(candidate.domain,candidate);
  }
  const companies = [];
  for (const company of [...unique.values()].sort((a,b)=>b.score-a.score).slice(0,limits.companies)) {
    try {
      const row = await persist(sid,icp,company);
      if (row) companies.push(prospectToUi(row));
    } catch (err) { if (err.status === 429 && companies.length) break; throw err; }
  }
  const next = offset + limit;
  return {companies,source:"Hunter",nextOffset:limits.paginate && !domain && rows.length === limit && next <= 10000 ? next : null};
}

export async function findContacts(sid, domain) {
  const icp = await context(sid);
  const lead = ok(await db.from("prospects").select("id,source").eq("startup_id",sid).eq("domain",domain).maybeSingle());
  if (!lead) throw new HttpError(404,"Discover this company first.");
  if (lead.source?.toLowerCase() !== "hunter") throw new HttpError(409,"Choose a Hunter-discovered prospect.");
  const roles = icp.roles.filter(role => role.trim());
  if (!roles.length) throw new HttpError(409,"Add decision-maker roles to your approved ICP.");
  const empty = reason => ({contacts:[],source:"Hunter",reason});
  const raw = await lookup(sid,domain,limits.contacts,{type:"personal",job_titles:roles.join(",")});
  if (!raw) return empty("Hunter has no data for this domain.");
  const company = evaluate(raw,icp);
  if (!company || company.score < 70) return empty("This company does not meet the 70-point ICP fit threshold.");
  const contact = selectContact(raw.emails);
  if (!contact) return empty("Hunter found no named personal contact matching the target roles.");
  const item = {name:[contact.first_name,contact.last_name].filter(Boolean).join(" "),email:contact.value,position:contact.position,
    confidence:contact.confidence ?? null,verification:contact.verification?.status || "unknown",source:"Hunter"};
  const saved = await persist(sid,icp,company,item);
  return saved ? {contacts:[item],source:"Hunter"} : empty("This contact could not be added to the saved prospect.");
}
