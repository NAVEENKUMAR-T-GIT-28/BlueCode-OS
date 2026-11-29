import 'dotenv/config';
import { createHash } from 'node:crypto';
import { db } from '../../src/infrastructure/database/supabase.js';

const marker = 'dev-gmail-delivery-test-v1';
const recipient = 'naveenkumarsnr28@gmail.com';

async function run(action) {
  if (process.env.NODE_ENV !== 'development') throw new Error('Requires NODE_ENV=development.');
  if (!['create', 'click-test', 'clean'].includes(action)) throw new Error('Expected create, click-test or clean.');
  const email = process.env.DEMO_USER_EMAIL?.trim().toLowerCase();
  if (!email) throw new Error('Set DEMO_USER_EMAIL to the demo workspace owner.');
  const { data: owner } = await db.from('users').select('startup_id').eq('email', email).single().throwOnError();
  const startup_id = owner.startup_id;
  // Stable IDs let a retry finish an interrupted seed without resetting an approved or sent draft.
  function id(kind) {
    const hex = createHash('sha256').update([marker, startup_id, kind].join(':')).digest('hex');
    return [hex.slice(0,8), hex.slice(8,12), '8'+hex.slice(13,16), 'a'+hex.slice(17,20), hex.slice(20,32)].join('-');
  }
  const prospect_id = id('prospect');
  if (action === 'clean') {
    await db.from('prospects').delete().eq('startup_id', startup_id).eq('id', prospect_id)
      .eq('source', marker).throwOnError();
    console.log('Test prospect cleanup complete.');
    return;
  }
  async function insert(table, row) {
    await db.from(table).upsert({ ...row, startup_id }, { onConflict: 'id', ignoreDuplicates: true }).throwOnError();
  }
  await insert('prospects', { id: prospect_id, company: 'BlueCode Mail Test Labs', source: marker });
  await insert('decision_makers', { id: id('contact'), prospect_id, name: 'Naveen', email: recipient, is_primary: true });
  const clickTest = action === 'click-test';
  await insert('outreach', { id: id(clickTest ? 'click-test' : 'draft'), prospect_id, decision_maker_id: id('contact'), status: 'draft',
    subject: clickTest ? 'BlueCode link tracking check' : 'BlueCode Gmail delivery test',
    body: clickTest ? 'Hi Naveen, please open https://google.com/ to test click tracking from BlueCode OS.' : 'Hi Naveen, this is a test of Gmail delivery from BlueCode OS.',
    ui: { email: recipient, ownerEmail: email, subjectCustomized: true, initialEmailCustomized: true } });
  console.log('BlueCode Mail Test Labs is ready in Outreach.');
}

run(process.argv[2]).catch(error => {
  console.error('[dev-gmail-test]', error.message);
  process.exitCode = 1;
});
