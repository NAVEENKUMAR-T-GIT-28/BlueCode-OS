import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'only-for-the-local-prospect-contract-test';
process.env.SUPABASE_URL = 'https://fixture.invalid';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-test';
const { createApp } = await import('../src/app.js');
const { signToken } = await import('../src/core/middleware/auth.js');

test('founder can load workspace separately and resolve outreach against the prospect list', async t => {
  const user = { id: 'user-1', startup_id: 'startup-1', role: 'owner' };
  const prospect = { id: 'row-1', client_ref: 'legacy-1', company: 'Acme', company_size: '11-50',
    icp_fit_score: 73, decision_makers: [{ name: 'Alex', is_primary: true }],
    prospect_signals: [{ signal_type: 'trigger', description: 'Expansion' }] };
  const rows = { users: [user], startups: [{ id: user.startup_id, status: 'active' }],
    subscriptions: [{ status: 'active' }], icps: [], activities: [], documents: [],
    outreach: [{ id: 'draft-1', prospect_id: prospect.id, prospect }], prospects: [prospect] };
  const app = createApp({ nodeEnv: 'test', corsOrigins: [] });
  const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = globalThis.fetch;
  let prospectReads = 0;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    assert.equal(url.hostname, 'fixture.invalid');
    const table = url.pathname.split('/').pop();
    if (table === 'prospects') {
      prospectReads++;
      assert.equal(url.searchParams.get('startup_id'), 'eq.startup-1');
      assert.match(url.searchParams.get('select'), /prospect_signals/);
    }
    const single = new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object');
    return Response.json(single ? rows[table][0] : rows[table], { headers: { 'content-range': '0-0/1' } });
  });
  const get = async path => {
    const response = await request(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      headers: { Authorization: `Bearer ${signToken(user)}` }
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const workspace = await get('workspace');
  assert.equal(prospectReads, 0);
  assert.equal('prospects' in workspace.data, false);
  const list = await get('prospects?view=ui');
  assert.equal(prospectReads, 1);
  const [company] = list.data;
  assert.equal(company.id, workspace.data.outreach[0].prospectId);
  assert.equal(company.person, 'Alex');
  assert.equal(company.score, 73);
  assert.equal(company.size, '11-50');
  assert.equal(company.trigger, 'Expansion');
  const expanded = await get('workspace?includeProspects=true');
  assert.equal(prospectReads, 2);
  assert.deepEqual(expanded.data.prospects, list.data);
});
