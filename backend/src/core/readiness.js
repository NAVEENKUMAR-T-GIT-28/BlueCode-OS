export const SCHEMA_VERSION = 45;
const expected = { trial: [0,3,400,600,200], starter: [5000,1,200,300,100], growth: [10000,3,400,600,200], pro: [15000,10,800,1200,400] };
export async function checkReadiness(db) {
  const [version, plans] = await Promise.all([
    db.rpc('bluecode_schema_version'),
    db.from('plans').select('code,price_inr,max_icps,max_prospects,max_emails,max_dm_searches'),
  ]);
  if (version.error || plans.error) throw Object.assign(new Error('Database unavailable'), {code:'DEPENDENCY_UNAVAILABLE'});
  if (version.data !== SCHEMA_VERSION) throw Object.assign(new Error('Schema mismatch'), {code:'DATABASE_SCHEMA_OUTDATED'});
  if (!Array.isArray(plans.data) || plans.data.length !== 4 || new Set(plans.data.map(p=>p.code)).size !== 4 || plans.data.some(p=>!Object.hasOwn(expected,p.code) || [p.price_inr,p.max_icps,p.max_prospects,p.max_emails,p.max_dm_searches].some((v,i)=>Number(v)!==expected[p.code][i]))) {
    throw Object.assign(new Error('Reference plans missing or incorrect'), {code:'DATABASE_SEED_INVALID'});
  }
}
