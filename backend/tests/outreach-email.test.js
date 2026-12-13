import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

Object.assign(process.env, {
  SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture',
  NODE_ENV:'test',AI_PROVIDER:'ollama',OLLAMA_BASE_URL:'http://127.0.0.1:11434',GMAIL_VERIFIED_ZERO_COST_CLIENT_ID:'client',JWT_SECRET: 'outreach-test-only', EMAIL_PROVIDER: 'GMAIL_API',
  GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', TOKEN_ENCRYPTION_KEY: 'ab'.repeat(32),
  CORS_ORIGINS:'http://localhost:5173', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/mail/auth/callback', PUBLIC_TRACKING_URL: 'https://tracking.invalid'
});
const { createApp } = await import('../src/app.js');
const { signToken } = await import('../src/core/middleware/auth.js');
const { seal } = await import('../src/infrastructure/providers/gmail/client.js');

test('receipt matching requires the exact sent envelope and thread',async()=>{
 const {matchesReceipt}=await import('../src/modules/outreach/services/reconcile.js');
 const row={sender:'sender@example.invalid',recipient:'recipient@example.invalid',subject:'Subject',internet_message_id:'<id@example.invalid>',thread_id:'thread'};
 const receipt={id:'provider',threadId:'thread',labelIds:['SENT'],payload:{headers:Object.entries({
  From:row.sender,To:row.recipient,Subject:row.subject,'Message-ID':row.internet_message_id
 }).map(([name,value])=>({name,value}))}};
 assert.ok(matchesReceipt(row,receipt));
 for(const field of Object.keys(row))assert.equal(matchesReceipt({...row,[field]:'other'},receipt),false);
 assert.equal(matchesReceipt(row,{...receipt,labelIds:['DRAFT']}),false);
 for(const invalid of [{...receipt,labelIds:'SENT'},{...receipt,id:123},{...receipt,threadId:123},
  {...receipt,payload:{headers:{}}},{...receipt,payload:{headers:[null]}},
  {...receipt,payload:{headers:[...receipt.payload.headers,{name:'From',value:row.sender}]}}])
  assert.equal(matchesReceipt(row,invalid),false);
});
test('Outreach owns Gmail submission, manual tracking, and previously mailed links', async t => {
  const user = { id: randomUUID(), startup_id: randomUUID(), role: 'owner' };
  const observations = new Map();
  let draft,revisionId,state,registered=false,stored,applied=false;
  const app=randomUUID(),batchId=randomUUID();
  const session={id:randomUUID(),startup_id:user.startup_id,user_id:user.id,expires_at:new Date(Date.now()+3600000).toISOString()};
  const evaluationId=randomUUID(),contactId=randomUUID();
  const contact={id:contactId,email:'test@example.org',position:'CEO'};
  const text='See http://google.com/ for this tracking check.';
  const prospectId = randomUUID();
  let suppressed = false, optedOut = false, syncFails = true;
  let challenge;
  let message, submissions = 0, threadReads = 0;
  const server = await new Promise(resolve => {
    const s = createApp({ nodeEnv: 'test', corsOrigins: ['http://localhost:5173'] }).listen(0, () => resolve(s));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if(url.hostname==='127.0.0.1')return Response.json({done:true,done_reason:'stop',response:JSON.stringify({subject:'Tracking check',body:'Synthetic draft',evidenceReferences:['company'],personalizationReason:'Company',callToAction:'discovery_conversation',warnings:[]})});
    if(url.pathname==='/revoke')return new Response(null,{status:200});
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
    const rows = {founder_sessions:[session],icps:[{roles:['CEO']}],users: [user], startups: [{status:'active',product:'Product'}], subscriptions: [{id:prospectId,status:'active'}],
      mailbox_connections: [{provider:'google', email:'sender@example.org', connected:true, gmail_refresh_cipher:seal('token', user.startup_id)}] };
    const respond=data=>Response.json(new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object')?data:[data]);
    if(rows[table])return respond(rows[table][0]);
    if(table==='read_discovery')return Response.json({items:[{id:prospectId,company:'Mail Test Labs',evaluation_id:evaluationId,icp_id:randomUUID(),icp_revision:new Date().toISOString(),domain:'example.org',status:'qualified',current_revision:true,contacts:[contact]}]});
    if(table==='outreach_restrictions')return Response.json([]);
    if(table==='outreach_generation'){
      assert.equal(body.actor,user.id);
      assert.equal(body.sid,user.startup_id);
      const input={recipient:contact.email,context:{company:'Mail Test Labs',product:'Product',position:'CEO',
        settings:body.generation_settings,evidence:{company:'Mail Test Labs'}}};
      if(body.plans){assert.deepEqual(body.plans[0].input,input);registered=true;}
      return Response.json({batchId,registered,items:applied?[{id:draft.id,revisionId,status:'draft'}]:
        [{status:'generate',input,applicationId:app,operationKey:'outreach:'+batchId+':'+prospectId,
          target:{evaluationId,contactId,batchId,itemIndex:1}}]});
    }
    if(table==='prepare_ai_application'){assert.ok(registered);return Response.json(app);}
    if(table==='read_ai_application')return Response.json({applicationId:app,state:'bound',executionId:'123'});
    if(table==='apply_outreach_application'){
      assert.deepEqual(body,{sid:user.startup_id,actor:user.id,application_id:app,execution_id:'123'});
      draft={id:randomUUID(),status:'draft',subject:stored.subject,body:stored.body,recipient:contact.email};
      revisionId=randomUUID();applied=true;
      return Response.json({id:draft.id,revisionId,status:draft.status});
    }
    if(table==='claim_ai_execution')return Response.json({status:'claimed',executionId:'123',token:randomUUID()});
    if(table==='dispatch_ai_execution')return Response.json('dispatching');
    if(table==='complete_ai_execution'){stored=body.validated_result;return Response.json('settled');}
    if(table==='settle_claimed_ai')return Response.json('settled');
    if(table==='gmail_mailbox_transition'){
      if(body.action==='begin')state=body.payload.state_hash;
      if(body.action==='consume')return Response.json(state===body.payload.state_hash);
      return Response.json(true);
    }
    if(table==='outreach_draft_revisions')return respond({...draft,id:revisionId,approved_by:user.id});
    if(table==='outreach_revision'){
      const p=body.payload;
      assert.notEqual(body.action,'create');
      if(revisionId!==p.revisionId)return Response.json(null);
      else if(body.action==='edit'&&draft.status==='draft'){draft.subject=p.subject;draft.body=p.body;revisionId=randomUUID();}
      else if(body.action==='approve'&&draft.status==='draft')draft.status='approved';
      else if(body.action==='enqueue'&&draft.status==='approved'&&!suppressed&&!optedOut)draft.status='queued';
      else return Response.json(null);
      return Response.json({id:draft.id,revisionId,status:draft.status});
    }
    if(table==='outreach_dispatch'||table==='conversation_dispatch'){
      assert.equal(body.sid,user.startup_id);assert.equal(body.actor,user.id);
      if(body.action==='claim'){
        if(table==='outreach_dispatch')message={...draft,id:body.payload.claim,tracking_token:body.payload.token,links:body.payload.links,outreach_id:draft.id,sender:'sender@example.org'};
        return Response.json('claimed');
      }
      assert.equal(body.action,'confirmed');
      Object.assign(message,{submission:'SUBMITTED',gmail_id:body.payload.gmail_id,thread_id:body.payload.thread_id});
      draft.status='sent';
      return Response.json('settled');
    }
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
      headers:{ 'Content-Type':'application/json', Origin:'http://localhost:5173',...(method!=='GET'?{'X-CSRF-Token':'bluecode-browser'}:{}),...headers,...(auth&&{Cookie:['bc_access='+signToken(user,session),headers.Cookie].filter(Boolean).join('; ')}) },
      body: body && JSON.stringify(body) });
  assert.equal((await request('outreach/generate','POST',{requestKey:randomUUID(),selections:[{evaluationId,contactId}]})).status,201);
  assert.equal((await request('outreach/revisions','POST',{action:'regenerate',revisionId,outreachId:draft.id,requestId:randomUUID(),confirm:true})).status,400);
  assert.equal(submissions,0);
  const draftUrl = 'outreach/' + draft.id;
  assert.equal((await request(draftUrl)).status,200);
  assert.equal((await request('outreach?limit=0')).status,400);
  const page = await (await request('outreach?limit=2&offset=1')).json();
  assert.equal(page.outreach[0].company,'Mail Test Labs');
  assert.equal(page.total,2);
  for (const [subject,body] of [['\tTest',text],['Test\u2028',text],['Test\ud800',text],[' '.repeat(201)+'Test',text],['Test','bad\u0000body'],['Test','bad\ud800body'],['Test',' '.repeat(20001)+'body']]) {
    assert.equal((await request('outreach/revisions','POST',{revisionId,action:'edit',subject,body})).status,400);
  }
  assert.equal(submissions,0);
  assert.equal((await request('outreach/revisions','POST',{revisionId,action:'edit',subject:'Test',body:text})).status,200);
  assert.match(draft.body,/http:\/\/google\.com/);
  const syncDraft='outreach/revisions';
  const send = { action:'enqueue',revisionId, confirm:true };
  assert.equal((await request(syncDraft,'POST',send)).status,409);
  assert.equal(submissions,0);
  assert.equal((await request(syncDraft,'POST',{action:'approve',revisionId})).status,200);
  assert.equal((await request(syncDraft,'POST',{revisionId,action:'edit',subject:'Too late',body:text})).status,409);
  assert.equal((await request(syncDraft,'POST',{action:'approve',revisionId})).status,409);
  assert.equal((await request(syncDraft,'POST',{},false)).status,401);
  assert.equal((await request('outreach/messages','POST',send)).status,404);
  assert.equal((await request(draftUrl + '/approve','POST',{})).status,404);
  assert.equal((await (await request('mail/auth/status')).json()).connected, true);
  assert.equal((await request('mail/auth/connect','POST',{},false)).status,401);
  const connect = await request('mail/auth/connect','POST',{});
  const cookie = connect.headers.get('set-cookie').split(';')[0];
  const start = await connect.json();
  challenge = new URL(start.url).searchParams.get('code_challenge');
  assert.equal(new URL(start.url).searchParams.get('redirect_uri'), process.env.GOOGLE_REDIRECT_URI);
  const callback = 'mail/auth/callback?' + new URLSearchParams({state:start.state,code:'test-code'});
  assert.equal((await request(callback,'GET',undefined,false)).status,401);
  assert.equal((await request(callback)).status,400);
  const complete = await request(callback,'GET',undefined,true,{Cookie:cookie});
  assert.equal(complete.status,303);
  assert.equal(complete.headers.get('location'),'http://localhost:5173/settings');
  const relayResponse=await request('mail/auth/connect','POST',{});
  const relay=await relayResponse.json();
  challenge = new URL(relay.url).searchParams.get('code_challenge');
  assert.equal((await request('mail/auth/callback?' + new URLSearchParams({state:relay.state,code:'another-code'}),'GET',undefined,true,{Cookie:relayResponse.headers.get('set-cookie').split(';')[0],'X-CSRF-Token':'bluecode-browser'})).status,200);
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
  for (const submission of ['SENDING','DELIVERY_UNKNOWN','SEND_FAILED']) {
    message.submission=submission;
    const replay=await request(syncDraft,'POST',send);
    assert.equal(replay.status,200);
    assert.equal((await replay.json()).message.submission,submission);
    assert.equal(submissions,1);
  }
  message.submission='SUBMITTED';
  for (const prefix of ['outreach/track', 'mail/track']) {
    assert.equal((await request(prefix+'/click/'+message.tracking_token+'/00','GET',undefined,false)).status,404);
    assert.equal((await request(prefix+'/click/'+message.tracking_token+'/99','GET',undefined,false)).status,404);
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
