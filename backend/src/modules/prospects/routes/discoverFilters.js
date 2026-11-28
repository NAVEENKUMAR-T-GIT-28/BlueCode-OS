import { z } from "zod";
import { domainPattern } from "../../../infrastructure/providers/hunter/client.js";

const word = z.string().trim().min(1).max(200);
const domain = word.regex(domainPattern);
const integer = z.number().int().nonnegative();
const list = item => z.array(item).min(1).max(100);
const group = shape => z.object(shape).partial().strict().refine(value => Object.keys(value).length > 0);
const choices = item => ({ include: list(item), exclude: list(item) });
const match = z.enum(["all","any"]);
const location = group({ continent: word, business_region: word, country: z.string().regex(/^[A-Z]{2}$/), state: word, county: word, city: word });
const year = integer.min(1000).max(9999);
const range = type => group({ from: type, to: type }).refine(v => v.from == null || v.to == null || v.from <= v.to);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const discoverFilters = group({
  query: z.string().trim().min(1).max(2000),
  organization: group({ domain: list(domain), name: list(word), exclude: group({domain:list(domain),name:list(word).max(25)}) }),
  headquarters_location: group(choices(location)), industry: group(choices(word)),
  headcount: list(z.enum(["1-10","11-50","51-200","201-500","501-1000","1001-5000","5001-10000","10001+"])),
  company_type: group(choices(word)), keywords: group({...choices(word),match}),
  technology: group({...choices(word),match}), similar_to: group({domain,name:word}),
  year_founded: group({...choices(year),from:year,to:year}).refine(v => !(v.include || v.exclude) || (v.from == null && v.to == null)),
  funding: group({series:list(word),amount:range(integer),date:range(date)}),
  job_openings: group({hiring:z.boolean(),include_closed_roles:z.boolean(),department:list(word),job_title:group(choices(word)),
    posted_date:z.enum(["last7d","last30d","last90d"]),open_roles:range(integer)}),
  company_lists: group({exclude:list(integer.positive())})
}).refine(v => !v.query || Object.keys(v).length === 1, "Choose a description or structured filters.");
