import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

Object.assign(process.env, {
  SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture',
  JWT_SECRET: 'outreach-test-only', EMAIL_PROVIDER: 'GMAIL_API',
  GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', TOKEN_ENCRYPTION_KEY: 'ab'.repeat(32),
  CORS_ORIGINS:'http://localhost:5173', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/mail/auth/callback', PUBLIC_TRACKING_URL: 'https://tracking.invalid'
});
const { createApp } = await import('../src/app.js');
const { signToken } = await import('../src/core/middleware/auth.js');
const { seal } = await import('../src/infrastructure/providers/gmail/client.js');

test('Outreach owns Gmail submission, manual tracking, and previously mailed links', async t => {
  const user = { id: randomUUID(), startup_id: randomUUID(), role: 'owner' };
  const observations = new Map();
  let draft;
  const prospectId = randomUUID();
  let suppressed = false, optedOut = false, syncFails = true;
  let challenge;
  let message, submissions = 0, threadReads = 0;
  const server = await new Promise(resolve => {
    const s = createApp({ nodeEnv: 'test', corsOrigins: [] }).listen(0, () => resolve(s));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') {
      if (init.body.get('grant_type') === 'authorization_code') {
        assert.equal(createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'), challenge);
      }
      return Response.json({ access_token: 'test-access', refresh_token: 'test-refresh',
        scope: 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly' });
    }
    if (url.hostname === 'gmail.googleapis.com') {
      if (url.pathname.endsWith('/profile')) return Response.json({emailAddress:'sender@example.org'});
      if (url.pathname.endsWith('/messages/send')) {
        submissions++;
        return Response.json({ id: 'sent1', threadId: 'thread1' });
      }
      assert.ok(url.pathname.endsWith('/threads/thread1'));
      threadReads++;
      if (syncFails) return new Response(null,{status:503});
      return Response.json({ messages: [{ id: 'sent1' }, { id: 'incoming', internalDate: '1000', snippet: 'Interested',
        payload: { headers: [{ name: 'From', value: 'test@example.org' }, { name: 'Message-ID', value: '<reply@example.org>' }] } }] });
    }
    assert.equal(url.hostname, 'fixture.invalid');
    const table = url.pathname.split('/').pop();
    const body = init.body && JSON.parse(init.body);
    const rows = { users: [user], startups: [{status:'active'}], subscriptions: [{id:prospectId,status:'active'}],
      mailbox_connections: [{provider:'google', email:'sender@example.org', connected:true, gmail_refresh_cipher:seal('token', user.startup_id)}] };
    if (rows[table]) return Response.json(rows[table]);
    if (['activities','outreach_replies','follow_ups'].includes(table)) return Response.json([]);
    if (table === 'hunter_suppressions') return Response.json(suppressed ? [{domain:'example.org'}] : []);
    if (table === 'prospects') return Response.json([{id:prospectId, company:'Mail Test Labs'}]);
    if (table === 'outreach') {
      const params = url.searchParams;
      const single = new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object');
      if (init.method === 'POST') draft = {...body, id:randomUUID(), status:'draft'};
      else {
        assert.equal(params.get('startup_id'), 'eq.' + user.startup_id);
        if (init.method === 'PATCH') {
          if (params.get('status')?.startsWith('in.') && draft.status !== 'draft') return Response.json([]);
          Object.assign(draft, body);
        } else if (params.has('client_ref')) {
          return Response.json([]);
        } else if (!params.has('id')) {
          assert.equal(params.get('select'),'id,subject,status,followup_sequences(status),prospects(company)');
          assert.equal(params.get('limit'),'2');
          assert.equal(params.get('offset'),'1');
          return Response.json([{id:draft.id, subject:draft.subject, status:draft.status, prospects:{company:'Mail Test Labs'}}],
            {headers:{'content-range':'1-1/2'}});
        }
      }
      const row = {...draft, prospects:{decision_makers:[{email:'test@example.org',is_primary:true}]},
        mail_messages:message ? [{...message,mail_observations:[...observations.values()]}] : []};
      return Response.json(single ? row : [row]);
    }
    if (table === 'mail_observations') {
      if (url.searchParams.has('mail_messages.startup_id')) {
        assert.equal(url.searchParams.get('mail_messages.startup_id'), 'eq.' + user.startup_id);
        return Response.json(optedOut ? [{event_key:'unsubscribe'}] : []);
      }
      if (body) observations.set(body.event_key, body);
      const filter = url.searchParams.get('event_key');
      if (filter) return Response.json([...observations.values()].filter(o => filter === 'eq.' + o.event_key));
      return Response.json([...observations.values()]);
    }
    assert.equal(table, 'mail_messages');
    if (init.method === 'POST') message = {...body, created_at:new Date().toISOString()};
    if (init.method === 'PATCH') Object.assign(message, body);
    const key = url.searchParams.get('request_key');
    const result = message && (!key || key === 'eq.' + message.request_key)
      ? [{...message, mail_observations:[...observations.values()]}] : [];
    return Response.json(new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object') ? result[0] : result);
  });
  const request = (path, method = 'GET', body, auth = true, headers = {}) => localFetch(
    'http://127.0.0.1:' + server.address().port + '/api/' + path, { method, redirect:'manual',
      headers:{ 'Content-Type':'application/json', ...headers, ...(auth && {Authorization:'Bearer ' + signToken(user)}) },
      body: body && JSON.stringify(body) });
  assert.equal((await request('outreach','POST',{prospect_id:prospectId,subject:'Tracking check',body:'See http://google.com/ for this tracking check.'})).status,201);
  const draftUrl = 'outreach/' + draft.id;
  assert.equal((await request(draftUrl)).status,200);
  assert.equal((await request('outreach?limit=0')).status,400);
  const page = await (await request('outreach?limit=2&offset=1')).json();
  assert.equal(page.outreach[0].company,'Mail Test Labs');
  assert.equal(page.total,2);
  assert.match(draft.body,/http:\/\/google\.com/);
  assert.equal((await request(draftUrl,'PATCH',{subject:'Test'})).status,200);
  const syncDraft = 'outreach/messages/' + draft.id + '/sync';
  const send = { action:'send', to:'test@example.org', subject:draft.subject, body:draft.body, confirm:true };
  assert.equal((await request(syncDraft,'POST',send)).status,409);
  assert.equal(submissions,0);
  assert.equal((await request(draftUrl,'PATCH',{status:'approved'})).status,200);
  assert.equal((await request(draftUrl,'PATCH',{subject:'Too late'})).status,409);
  assert.equal((await request('outreach/ai/generate/' + draft.id,'POST',{})).status,409);
  assert.equal((await request(syncDraft,'POST',{},false)).status,401);
  assert.equal((await request('outreach/messages','POST',send)).status,404);
  assert.equal((await request(draftUrl + '/approve','POST',{})).status,404);
  assert.equal((await (await request('integrations/status')).json()).email.connected, true);
  assert.equal((await request('mail/auth/connect','POST',{},false)).status,401);
  const connect = await request('mail/auth/connect','POST',{});
  const cookie = connect.headers.get('set-cookie').split(';')[0];
  const start = await connect.json();
  challenge = new URL(start.url).searchParams.get('code_challenge');
  assert.equal(new URL(start.url).searchParams.get('redirect_uri'), process.env.GOOGLE_REDIRECT_URI);
  const callback = 'mail/auth/callback?' + new URLSearchParams({state:start.state,code:'test-code'});
  assert.equal((await request(callback,'GET',undefined,false)).status,400);
  const complete = await request(callback,'GET',undefined,false,{Cookie:cookie});
  assert.equal(complete.status,303);
  assert.equal(complete.headers.get('location'),'http://localhost:5173/outreach');
  const relay = await (await request('mail/auth/connect','POST',{})).json();
  challenge = new URL(relay.url).searchParams.get('code_challenge');
  assert.equal((await request('mail/auth/callback?' + new URLSearchParams({state:relay.state,code:'another-code'}))).status,200);
  assert.equal((await request(syncDraft,'POST',{...send,confirm:false})).status,400);
  suppressed = true;
  assert.equal((await request(syncDraft,'POST',send)).status,409);
  suppressed = false;
  optedOut = true;
  assert.equal((await request(syncDraft,'POST',send)).status,409);
  optedOut = false;
  for (let i = 0; i < 2; i++) {
    const result = await (await request(syncDraft,'POST',send)).json();
    assert.equal(result.message.submission,'SUBMITTED');
    assert.equal(result.synced,false);
  }
  assert.equal(submissions, 1);
  for (const prefix of ['outreach/track', 'mail/track']) {
    const click = await request(prefix + '/click/' + message.tracking_token + '/0','GET',undefined,false);
    assert.equal(click.status,302);
    assert.equal(click.headers.get('location'),'http://google.com/');
    assert.equal((await request(prefix + '/open/' + message.tracking_token + '.gif','GET',undefined,false)).headers.get('content-type'),'image/gif');
  }
  const detail = await (await request(draftUrl)).json();
  assert.deepEqual(detail.outreach.mail_messages[0].mail_observations.map(o => o.kind), ['CLICKED','OPENED']);
  assert.equal(threadReads,0);
  syncFails = false;
  assert.equal((await request('outreach/messages/' + message.id + '/sync','POST',{})).status,200);
  assert.equal(threadReads,1);
  assert.equal(observations.get('incoming').kind,'REPLIED');
  const reply = await request('outreach/messages/' + message.id + '/sync','POST',{action:'reply',
    eventKey:'incoming', body:'Thanks for replying.', confirm:true, requestId:randomUUID()
  });
  assert.equal(reply.status,200);
  assert.equal(submissions,2);
  assert.equal((await request('mail/auth/disconnect','POST',{})).status,204);
});
