import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
const email = 'test@bluecode.com';
const name = 'Bluecode Testing account';
const password = 'bluecode@123';

async function run() {
  const [action, address, ...extra] = process.argv.slice(2);
  const recipient = z.string().trim().email().max(254).safeParse(address);
  if (action === 'prospect' && (!recipient.success || extra.length))
    throw new Error('Usage: npm run seed:test-mail-prospect -- teammate@example.com');
  if (!['user','prospect'].includes(action)) throw new Error('Unknown seed command.');
  if (process.env.NODE_ENV !== 'development') throw new Error('Set NODE_ENV=development in backend/.env.');
  const { db } = await import('../src/infrastructure/database/supabase.js');
  let { data: owner } = await db.from('users').select('id,startup_id,name,password_hash')
    .eq('email', email).maybeSingle().throwOnError();
  if (owner && (owner.name !== name || !(await bcrypt.compare(password, owner.password_hash))))
    throw new Error('That login already belongs to a different account.');
  if (action === 'user') {
    if (!owner) {
      const { data } = await db.rpc('register_startup_user', {
        p_name:name, p_email:email, p_password_hash:await bcrypt.hash(password,12),
        p_trial_ends_at:new Date(Date.now()+15*86400000).toISOString(),
        p_legal_consents:[], p_ip:null, p_user_agent:'BlueCode team test seed'
      }).throwOnError();
      owner = Array.isArray(data) ? data[0] : data;
    }
    const { seedDemoWorkspace } = await import('../src/modules/workspace/services/demoSeed.js');
    const result = await seedDemoWorkspace(owner.startup_id, owner.id);
    console.log(email, result);
    return;
  }
  if (!owner) throw new Error('Run npm run seed:test-user first.');
  const startup_id = owner.startup_id;
  const mailbox = recipient.data.toLowerCase();
  function id(kind) {
    const hex = createHash('sha256').update([startup_id,'team-test',mailbox,kind].join(':')).digest('hex');
    return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
  }
  const prospect_id = id('prospect');
  async function insert(table,row) {
    await db.from(table).upsert({...row,startup_id},{onConflict:'id',ignoreDuplicates:true}).throwOnError();
  }
  await insert('prospects',{id:prospect_id, company:'BlueCode Mail Test Labs',source:'team-test-mail'});
  await insert('decision_makers',{id:id('contact'),prospect_id,name:'BlueCode Test Contact',email:mailbox,is_primary:true});
  console.log('BlueCode Mail Test Labs is ready for a new outreach to', mailbox);
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
