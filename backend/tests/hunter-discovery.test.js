import test from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  SUPABASE_URL:'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY:'fixture',
  Hunter_Lock_Key:'false', HUNTER_API_KEY:'fixture'
});
const {discoverCompanies,findContacts} = await import('../src/modules/prospects/services/discovery.js');

test('approved ICP discovers a company and retrieves its highest-confidence matching personal contact', async t => {
  const icp = {id:'icp', industries:['Software'], geography:'Chennai, India', company_size:'1-10, 51-200', roles:['Founder']};
  const company = {domain:'example.org', organization:'Example'};
  const person = {type:'personal', value:'founder@example.org', position:'Co-Founder', first_name:'Test', confidence:92};
  const saved = [];
  t.mock.method(globalThis,'fetch', async (input,init) => {
    const url = new URL(input);
    if (url.hostname === 'api.hunter.io') {
      if (url.pathname.endsWith('/discover')) {
        assert.match(JSON.parse(init.body).query, /Software/);
        return Response.json({data:[company]});
      }
      assert.equal(url.searchParams.get('job_titles'),'Founder');
      assert.equal(url.searchParams.get('type'),'personal');
      return Response.json({data:{...company,industry:'Software',country:'IN',headcount:'51-200',
        emails:[{...person,type:'generic',confidence:99},person]}});
    }
    switch (url.pathname.split('/').pop()) {
      case 'icps': return Response.json([icp]);
      case 'prospects': return Response.json([{id:'prospect',source:'Hunter'}]);
      case 'hunter_suppressions': return Response.json([]);
      case 'hunter_requests': return Response.json({id:'attempt'});
      case 'hunter_save': {
        const payload = JSON.parse(init.body);
        assert.equal(payload.p_sid,'workspace');
        saved.push(payload);
        return Response.json({id:'prospect', company:'Example',domain:company.domain});
      }
      default: throw new Error('Unexpected database call');
    }
  });
  const result = await discoverCompanies('workspace',{offset:0});
  assert.equal(result.companies[0].domain,company.domain);
  const found = await findContacts('workspace', company.domain);
  assert.equal(found.contacts[0].email,person.value);
  assert.equal(saved[1].p_company.score,100);
  assert.equal(saved[1].p_contact.email,person.value);
});

test('Hunter records reported credits on rejection and never redispatches after a receipt write failure', async t=>{
  const {requestHunter}=await import('../src/infrastructure/providers/hunter/client.js');
  let dispatches=0;
  const updates=[];
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    if(new URL(input).hostname==='api.hunter.io'){
      dispatches++;
      return dispatches===1 ? Response.json({meta:{credits_used:0}},{status:429}) : Response.json({data:[]});
    }
    if(init.method==='PATCH'){
      updates.push(JSON.parse(init.body));
      if(updates.length===2) return Response.json({message:'synthetic receipt failure'},{status:400});
    }
    return Response.json({id:1});
  });
  await assert.rejects(requestHunter('workspace','discover',{},{}),{status:429});
  await assert.rejects(requestHunter('workspace','discover',{},{}),/requires reconciliation/);
  assert.deepEqual(updates,[{http_status:429,reported_credits:0},{http_status:200,reported_credits:null}]);
  assert.equal(dispatches,2);
});
