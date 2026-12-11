import { createHash } from 'node:crypto';
import { db } from '../../../infrastructure/database/supabase.js';

export const marker = 'dev-gmail-delivery-test-v1';
const company = 'BlueCode Mail Test Labs';
const email = 'naveenkumarsnr28@gmail.com';

export function fixtureId(startupId, kind) {
  const hex = createHash('sha256').update([marker,startupId,kind].join(':')).digest('hex');
  return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
}

export async function seedDemoWorkspace(startupId) {
  // Both historical mail-test seeders used this company, with different IDs.
  const {data:existing} = await db.from('prospects').select('id,source')
    .eq('startup_id',startupId).eq('company',company).maybeSingle().throwOnError();
  const prospectId = existing?.id ?? fixtureId(startupId,'prospect');
  if (!existing) {
    await db.from('prospects').upsert({id:prospectId,startup_id:startupId,company,
      source:marker,icp_fit_score:95},{onConflict:'id',ignoreDuplicates:true}).throwOnError();
  }
  const {data:contacts} = await db.from('decision_makers').select('id,email,is_primary')
    .eq('startup_id',startupId).eq('prospect_id',prospectId).throwOnError();
  const match = contacts.find(row=>row.email?.toLowerCase()===email);
  if (!match && contacts.length) throw new Error('Existing mail-test contact differs. Review the workspace before seeding.');
  const contactId = match?.id ?? fixtureId(startupId,'contact');
  if (!match) {
    await db.from('decision_makers').upsert({id:contactId,startup_id:startupId,prospect_id:prospectId,
      name:'Naveen',email,is_primary:true},{onConflict:'id',ignoreDuplicates:true}).throwOnError();
  }
  return {prospectId,contactId,seeded:!existing || !match};
}
