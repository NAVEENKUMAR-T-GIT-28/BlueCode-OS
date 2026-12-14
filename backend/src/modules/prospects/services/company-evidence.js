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
    if (value.trim()) fields[key] = value.trim();
  }
  if (!Object.keys(fields).length) throw Error('Enter at least one company fact');
  return {fields, sourceUrl:url.href, suppliedBy:actor, suppliedAt:now, status:'founder_supplied_unverified'};
}
