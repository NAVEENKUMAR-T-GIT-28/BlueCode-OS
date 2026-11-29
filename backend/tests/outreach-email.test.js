import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

Object.assign(process.env, {
  SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture',
  JWT_SECRET: 'outreach-test-only', EMAIL_PROVIDER: 'GMAIL_API',
  GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', TOKEN_ENCRYPTION_KEY: 'ab'.repeat(32),
  GOOGLE_REDIRECT_URI: 'http://localhost:5173/oauth/gmail/callback', PUBLIC_TRACKING_URL: 'https://tracking.invalid'
});
const { createApp } = await import('../src/app.js');
const { signToken } = await import('../src/core/middleware/auth.js');
const { seal } = await import('../src/infrastructure/providers/gmail/client.js');

test('Outreach owns Gmail submission, manual tracking, and previously mailed links', async t => {
  const user = { id: randomUUID(), startup_id: randomUUID(), role: 'owner' };
  const observations = new Map();
  let draft;
  const prospectId = randomUUID();
  let message, submissions = 0, threadReads = 0;
  const server = await new Promise(resolve => {
    const s = createApp({ nodeEnv: 'test', corsOrigins: [] }).listen(0, () => resolve(s));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'test-access',
      refresh_token: 'test-refresh', scope: 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly' });
    if (url.hostname === 'gmail.googleapis.com') {
      if (url.pathname.endsWith('/profile')) return Response.json({emailAddress:'sender@example.org'});
      if (url.pathname.endsWith('/messages/send')) {
        submissions++;
        return Response.json({ id: 'sent1', threadId: 'thread1' });
      }
      assert.ok(url.pathname.endsWith('/threads/thread1'));
      threadReads++;
      return Response.json({ messages: [{ id: 'sent1' }, { id: 'incoming', internalDate: '1000', snippet: 'Interested',
        payload: { headers: [{ name: 'From', value: 'test@example.org' }, { name: 'Message-ID', value: '<reply@example.org>' }] } }] });
    }
    assert.equal(url.hostname, 'fixture.invalid');
    const table = url.pathname.split('/').pop();
    const body = init.body && JSON.parse(init.body);
    const rows = { users: [user], startups: [{status:'active'}], subscriptions: [{status:'active'}],
      mailbox_connections: [{email:'sender@example.org', connected:true, gmail_refresh_cipher:seal('token', user.startup_id)}] };
    if (rows[table]) return Response.json(rows[table]);
    if (table === 'activities') return Response.json([]);
    if (table === 'prospects') return Response.json([{id:prospectId, company:'Mail Test Labs'}]);
    if (table === 'outreach') {
      const params = url.searchParams;
      const single = new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object');
      if (init.method === 'POST') draft = {...body, id:randomUUID(), status:'draft'};
      else {
        assert.equal(params.get('startup_id'), 'eq.' + user.startup_id);
        if (init.method === 'PATCH') {
          assert.match(params.get('status'), /^in/);
          if (draft.status !== 'draft') return Response.json([]);
          Object.assign(draft, body);
        } else if (!params.has('id')) {
          assert.equal(params.get('select'),'id,subject,status,prospects(company)');
          assert.equal(params.get('limit'),'2');
          assert.equal(params.get('offset'),'1');
          return Response.json([{id:draft.id, subject:draft.subject, status:draft.status, prospects:{company:'Mail Test Labs'}}],
            {headers:{'content-range':'1-1/2'}});
        }
      }
      return Response.json(single ? draft : [draft]);
    }
    if (table === 'mail_observations') {
      if (body) observations.set(body.event_key, body);
      const filter = url.searchParams.get('event_key');
      if (filter) return Response.json([...observations.values()].filter(o => filter === 'eq.' + o.event_key));
      return Response.json([...observations.values()]);
    }
    assert.equal(table, 'mail_messages');
    if (init.method === 'POST') message = body;
    if (init.method === 'PATCH') Object.assign(message, body);
    const key = url.searchParams.get('request_key');
    const result = message && (!key || key === 'eq.' + message.request_key)
      ? [{...message, mail_observations:[...observations.values()]}] : [];
    return Response.json(new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object') ? result[0] : result);
  });
  const request = (path, method = 'GET', body, auth = true) => localFetch(
    'http://127.0.0.1:' + server.address().port + '/api/' + path, { method, redirect:'manual',
      headers:{ 'Content-Type':'application/json', ...(auth && {Authorization:'Bearer ' + signToken(user)}) },
      body: body && JSON.stringify(body) });
  assert.equal((await request('outreach','POST',{prospect_id:prospectId})).status,201);
  const draftUrl = 'outreach/' + draft.id;
  assert.equal((await request(draftUrl)).status,200);
  assert.equal((await request('outreach?limit=0')).status,400);
  const page = await (await request('outreach?limit=2&offset=1')).json();
  assert.equal(page.outreach[0].company,'Mail Test Labs');
  assert.equal(page.total,2);
  assert.equal((await request('outreach/ai/generate/' + draft.id,'POST',{})).status,200);
  assert.match(draft.body,/http:\/\/google\.com/);
  assert.equal((await request(draftUrl,'PATCH',{subject:'Test'})).status,200);
  assert.equal((await request(draftUrl + '/approve','POST',{})).status,200);
  assert.equal((await request(draftUrl,'PATCH',{subject:'Too late'})).status,409);
  assert.equal((await request('outreach/ai/generate/' + draft.id,'POST',{})).status,409);
  assert.equal((await request('outreach/messages','GET',undefined,false)).status, 401);
  assert.equal((await request('mail/send','POST',{})).status, 404);
  assert.equal((await (await request('outreach/mailbox')).json()).connected, true);
  const start = await (await request('outreach/mailbox/oauth/start')).json();
  assert.equal(new URL(start.url).searchParams.get('redirect_uri'), process.env.GOOGLE_REDIRECT_URI);
  assert.equal((await request('outreach/mailbox/oauth/complete','POST',{state:start.state,code:'test-code'})).status,200);
  const send = { to:'test@example.org', subject:'Tracking', body:'Visit example.org', confirm:true, requestId:randomUUID() };
  for (let i = 0; i < 2; i++) assert.equal((await (await request('outreach/messages','POST',send)).json()).submission,'SUBMITTED');
  assert.equal(submissions, 1);
  for (const prefix of ['outreach/track', 'mail/track']) {
    const click = await request(prefix + '/click/' + message.tracking_token + '/0','GET',undefined,false);
    assert.equal(click.status,302);
    assert.equal(click.headers.get('location'),'https://example.org');
    assert.equal((await request(prefix + '/open/' + message.tracking_token + '.gif','GET',undefined,false)).headers.get('content-type'),'image/gif');
  }
  const list = await (await request('outreach/messages')).json();
  assert.deepEqual(list.messages[0].mail_observations.map(o => o.kind), ['CLICKED','OPENED']);
  assert.equal(threadReads,0);
  assert.equal((await request('outreach/messages/' + message.id + '/sync','POST',{})).status,200);
  assert.equal(threadReads,1);
  assert.equal(observations.get('incoming').kind,'REPLIED');
  const reply = await request('outreach/messages','POST',{parentMessageId:message.id,
    eventKey:'incoming', body:'Thanks for replying.', confirm:true, requestId:randomUUID()
  });
  assert.equal(reply.status,200);
  assert.equal(submissions,2);
  assert.equal((await request('outreach/mailbox','DELETE')).status,204);
});
