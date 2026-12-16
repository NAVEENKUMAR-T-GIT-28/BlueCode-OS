import {normalizeObservedBand} from '../../../infrastructure/providers/hunter/criteria.js';
// Founder-supplied evidence is staged separately from immutable provider observations.
export const evidenceFields = Object.freeze(['industry','location','company_size','company_type','description']);
export function stageCompanyEvidence(input, actor, now = new Date().toISOString()) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !actor) throw Error('Invalid evidence');
  if (Object.keys(input).some(k => !['sourceUrl', ...evidenceFields].includes(k))) throw Error('Unknown evidence field');
  const url = new URL(input.sourceUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048) throw Error('Use a public HTTPS source URL');
  const fields = {};
  for (const key of evidenceFields) {
    const value = input[key];
    if (value == null || value === '') continue;
    if (typeof value !== 'string' || value.includes('\0') || value.trim().length > (key === 'description' ? 1200 : 200)) throw Error('Invalid '+key);
    const fact = value.trim();
    if (fact) fields[key] = key === 'company_size' ? normalizeObservedBand(fact) : fact;
  }
  if (!Object.keys(fields).length) throw Error('Enter at least one company fact');
  return {fields, sourceUrl:url.href, suppliedBy:actor, suppliedAt:now, status:'founder_supplied_unverified'};
}

// Reference comparator for controlled correction. Compare effective snapshot facts,
// not the staged form, citation, timestamp, offering or evaluation metadata.
// Database reservation must enforce the same rule under its existing locks.
export function canonicalCorrectionFacts(company) {
  const keys = ['industry','geography','size','type','description'];
  if (!company || keys.some(key => typeof company[key] !== 'string' || !company[key].trim())) return null;
  return Object.fromEntries(keys.map(key => {
    const value = company[key].trim().replace(/\s+/gu, ' ');
    return [key, (key === 'size' ? normalizeObservedBand(value) : value).toLowerCase()];
  }));
}
export function hasMaterialCorrection(previous, candidate) {
  const before = canonicalCorrectionFacts(previous);
  const after = canonicalCorrectionFacts(candidate);
  return before !== null && after !== null && Object.keys(before).some(key => before[key] !== after[key]);
}

// Only address-specific development observations may be corrected, never Hunter facts.
export function effectiveRecoveryFacts(prospect, item, evidence, jobId) {
  const o = item.observation, v = evidence.fields;
  const synthetic = prospect.source === 'dev-gmail-delivery-test-v1' &&
    prospect.domain === prospect.id + '.invalid' && o.domain === prospect.domain &&
    o.source === 'Synthetic test' && o.operation === 'test-recipient:' + jobId &&
    evidence.sourceUrl === 'https://example.invalid/synthetic';
  const choose = (observed, staged) => synthetic ? staged : (observed || staged);
  return {synthetic, company: {industry:choose(o.industry,v.industry),
    geography:choose(o.location,v.location),size:choose(o.size,v.company_size),
    type:choose(item.company_type,v.company_type),description:synthetic && v.description ?
      'Synthetic test. '+v.description : choose(o.description,v.description)}};
}
