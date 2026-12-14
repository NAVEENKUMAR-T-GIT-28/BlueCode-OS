import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

Object.assign(process.env,{SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'test',
  EMAIL_PROVIDER:'GMAIL_API', GOOGLE_REDIRECT_URI:'http://localhost/callback', GMAIL_VERIFIED_ZERO_COST_CLIENT_ID:'fixture',GOOGLE_CLIENT_ID:'fixture', GOOGLE_CLIENT_SECRET:'fixture',
  TOKEN_ENCRYPTION_KEY:'ab'.repeat(32),JWT_SECRET:'test'});
const {processClaim}=await import('../src/modules/followups/worker.js');
const {seal}=await import('../src/infrastructure/providers/gmail/client.js');

test('follow-up generation rejects missing and mock provenance before saving',async()=>{
 const {followupBody}=await import('../src/modules/followups/routes.js');
 const output={body:'Follow-up'};
 for(const provider of [undefined,'',' Mock '])assert.throws(()=>followupBody({provider,output}),/Mock follow-ups/);
 assert.equal(followupBody({provider:'ollama',output}),output.body);
});

test('automatic replies do not count as human and ambiguous messages block dispatch',async()=>{
 const {classifyIncoming}=await import('../src/modules/outreach/services/message.js');
 const original={recipient:'person@example.org',gmail_id:'sent'};
 const headers=[{name:'From',value:original.recipient},{name:'Auto-Submitted',value:'auto-replied'}];
 const message={id:'incoming',payload:{headers},internalDate:'1000'};
 assert.equal(classifyIncoming(message,original),null);
 headers[1]={name:'Subject',value:'Out of office'};
 assert.throws(()=>classifyIncoming(message,original),/Ambiguous/);
 headers.pop();
 assert.equal(classifyIncoming(message,original).kind,'REPLIED');
 headers[0].value='alias@example.org';
 assert.throws(()=>classifyIncoming(message,original),/Ambiguous Gmail thread sender/);
});
function setup(t,scenario) {
  const sid=randomUUID(), outreach=randomUUID(), id=randomUUID();
  const original={id:randomUUID(),startup_id:sid,outreach_id:outreach,subject:'QA outreach',
    sender:'sender@example.org',recipient:'prospect@example.org',gmail_id:'original-gmail',thread_id:'thread'};
  const lease=randomUUID();
  const row={id,startup_id:sid,outreach_id:outreach,original_id:original.id,original,stage:1,
    revision_id:id,send_revision:id,lease_id:lease,next_at:new Date(0).toISOString(),approved:true,status:'due',first_body:'Checking in.',final_body:'Final note.',
    outreach:{status:'sent',prospects:{company:'QA',decision_makers:[{email:original.recipient}]}}};
  const thread=[{id:original.gmail_id,labelIds:['SENT'],payload:{headers:[{name:'Message-ID',value:'<original@example.org>'}]}}];
  if(scenario==='bounce')thread.push({id:'failure',internalDate:'1000',snippet:'5.1.1 address not found',
    payload:{headers:[{name:'From',value:'postmaster@example.org'}]}});
  let failures=0;
  let stored, sends=0, reads=0, grants=0, failReceipt=scenario==='lost receipt';
  const response=data=>Response.json(data);
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input);
    if(url.hostname==='oauth2.googleapis.com'){
      assert.equal(init.body.get('grant_type'),'refresh_token');
      grants++; return response({access_token:'access'});
    }
    if(url.hostname==='gmail.googleapis.com'){
      if(url.pathname.endsWith('/threads/thread')) {
        reads++;
        return scenario==='gmail unavailable'?new Response(null,{status:503}):response({messages:thread});
      }
      assert.ok(url.pathname.endsWith('/messages/send'));
      assert.equal(JSON.parse(init.body).threadId,'thread');
      sends++;
      if(scenario?.status) return new Response(null,{status:scenario.status});
      thread.push({id:'sent-followup',threadId:'thread',labelIds:['SENT'],internalDate:String(Date.now()),payload:{headers:[
        {name:'From',value:original.sender},{name:'To',value:original.recipient},{name:'Subject',value:original.subject},
        {name:'Message-ID',value:'<'+stored.id+'@example.org>'}]}});
      return response(scenario==='malformed receipt'?{id:123,threadId:'thread'}:{id:'sent-followup',threadId:'thread'});
    }
    const name=url.pathname.split('/').pop(),q=url.searchParams;
    const body=init.body && JSON.parse(init.body);
    const single=new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object');
    const rows=items=>response(single?items[0]:items);
    switch(name) {
      case 'outreach':return rows([row.outreach]);
      case 'followup_sequences':
        if(init.method==='PATCH'){Object.assign(row,body);return response([]);}
        return rows([row]);
      case 'users':return rows([{id:'user',startup_id:sid}]);
      case 'startups':return rows([{status:'active'}]);
      case 'subscriptions':return rows([{status:'active'}]);
      case 'mailbox_connections':return rows(scenario==='missing connection'?[]:[{email:original.sender,gmail_refresh_cipher:seal('refresh',sid)}]);
      case 'hunter_suppressions':return rows(scenario==='suppressed'?[{domain:'example.org'}]:[]);
      case 'mail_observations':
        if(q.has('or') && scenario==='unsubscribed') return rows([{event_key:'opt-out'}]);
        return response([]);
      case 'outreach_replies':return response([]);
      case 'gmail_mailbox_transition':return response(true);
      case 'usage_events':
        assert.equal(q.get('startup_id'),'eq.'+sid);
        assert.equal(q.get('user_id'),'eq.user');
        assert.equal(q.get('operation_key'),'eq.mail:'+id);
        return rows([{reserved_cost:'0.0000'}]);
      case 'followup_dispatch':
        if(body.action==='claim'){
          assert.equal(body.payload.lease,lease);
          assert.equal(body.payload.revision,id);
          assert.ok(!stored);
          stored={...original,id:body.payload.claim,internet_message_id:'<'+body.payload.claim+'@example.org>',draft_revision_id:id,submission:'SENDING'};
          return response('claimed');
        }
        if(body.action==='failed'){
          assert.equal(body.payload.proof,'provider_rejection');
          failures++;stored.submission='SEND_FAILED';
          return scenario.lostAck?responseError():response('settled');
        }
        if(failReceipt){failReceipt=false;return responseError();}
        if((scenario==='malformed receipt'||scenario.status===503)&&body.action==='uncertain'){
          stored.submission='DELIVERY_UNKNOWN';return response('settled');
        }
        assert.equal(body.action,'confirmed');
        assert.equal(body.payload.cost,0);
        Object.assign(stored,{gmail_id:'sent-followup',submission:'SUBMITTED',accepted_at:new Date().toISOString()});
        return response('settled');
      case 'mail_messages':
        if(init.method==='PATCH'){
          if(failReceipt){failReceipt=false;return responseError();}
          Object.assign(stored,body);return rows([stored]);
        }
        if(q.has('request_key'))return rows(stored?[stored]:[]);
        return rows([q.get('id')==='eq.'+original.id?original:stored]);
      default:throw new Error('Unexpected fixture request '+name);
    }
  });
  function responseError(){return Response.json({code:'XX000',message:'fixture write failure'},{status:500});}
  return { row, failures:()=>failures, run:()=>processClaim({...row,lease_id:lease}), sends:()=>sends, reads:()=>reads, grants:()=>grants };
}

for(const [scenario,status] of [['missing connection','due'],['gmail unavailable','due'],['unsubscribed','cancelled'],['suppressed','cancelled'],['bounce','cancelled']]){
  test('worker handles '+scenario+' without sending',async t=>{
    const f=setup(t,scenario);await f.run();assert.equal(f.sends(),0);assert.equal(f.row.status,status);
    if(status==='due')assert.ok(f.row.retry_at);
  });
}
test('worker refreshes credentials and sends an approved stage within the original thread',async t=>{
  const f=setup(t,'normal');await f.run();assert.equal(f.sends(),1);assert.equal(f.row.stage,2);assert.ok(f.grants()>0);
});
test('worker recovers the Gmail receipt after a database write failure without resending',async t=>{
  const f=setup(t,'lost receipt');const lease=f.row.lease_id;await f.run();
  assert.equal(f.row.stage,1);assert.equal(f.sends(),1);
  f.row.lease_id=lease;await f.run();
  assert.equal(f.row.stage,2);assert.equal(f.sends(),1);
});

test('approval alone never sends, explicit send rechecks Gmail and the next stage waits', async t => {
  const f = setup(t, 'normal');
  const lease = f.row.lease_id;
  f.row.approved = false; f.row.send_revision=null;
  await f.run();
  assert.equal(f.reads(), 1);
  Object.assign(f.row, { approved:true, lease_id:lease, next_at:new Date(0).toISOString() });
  await f.run();
  assert.equal(f.reads(),2);assert.equal(f.sends(),0);
  Object.assign(f.row,{lease_id:lease,send_revision:f.row.revision_id,next_at:new Date(0).toISOString()});
  await f.run();assert.equal(f.reads(),3);
  assert.equal(f.sends(), 1);
  Object.assign(f.row, { lease_id:lease, next_at:new Date(0).toISOString() });
  await f.run();
  assert.equal(f.reads(),4);assert.equal(f.row.status,'due');
  Object.assign(f.row,{lease_id:lease,stage:3,next_at:new Date(0).toISOString()});
  await f.run();assert.equal(f.reads(),5);
  assert.equal(f.row.status, 'completed_no_reply');
});

test('malformed Gmail acknowledgement remains uncertain and recovers without resending',async t=>{
  const f=setup(t,'malformed receipt');const lease=f.row.lease_id;await f.run();
  assert.equal(f.row.stage,1);assert.equal(f.sends(),1);assert.ok(f.row.retry_at);
  f.row.lease_id=lease;await f.run();
  assert.equal(f.row.stage,2);assert.equal(f.sends(),1);
});

for(const status of [400,401,403,404,429]){
 test('definitive Gmail '+status+' pauses the rejected revision without retry',async t=>{
  const f=setup(t,{status});await f.run();
  assert.equal(f.row.status,'paused');assert.equal(f.row.retry_at,null);
  assert.equal(f.row.send_revision,null);assert.equal(f.row.approved,false);
  assert.match(f.row.last_error,/Gmail rejected/);
  await f.run();assert.equal(f.sends(),1);assert.equal(f.failures(),1);
 });
}
test('restart after lost rejection acknowledgement reads SEND_FAILED without Gmail or resettlement',async t=>{
 const f=setup(t,{status:400,lostAck:true});const lease=f.row.lease_id;
 await f.run();assert.ok(f.row.retry_at);assert.equal(f.row.status,'due');
 f.row.lease_id=lease;await f.run();
 assert.equal(f.row.status,'paused');assert.equal(f.row.retry_at,null);
 assert.equal(f.sends(),1);assert.equal(f.reads(),1);assert.equal(f.failures(),1);
});
test('Gmail 503 lacking a receipt stays uncertain across worker retries',async t=>{
 const f=setup(t,{status:503});const lease=f.row.lease_id;
 await f.run();f.row.lease_id=lease;await f.run();
 assert.equal(f.sends(),1);assert.equal(f.failures(),0);assert.equal(f.row.status,'due');
 assert.ok(f.row.retry_at);assert.ok(f.row.send_revision);
});
