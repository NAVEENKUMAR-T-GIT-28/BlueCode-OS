import test from 'node:test';
import assert from 'node:assert/strict';
import {filters,rankContacts,processDiscovery,hunterTransport} from '../src/modules/prospects/services/discovery-worker.js';

const icp={industries:['Software Development'],geography:'India',company_size:'11-50',roles:['CEO'],target_company_types:'privately held'};
test('exact filters only, no widening or inferred B2B classification',()=>{
 assert.deepEqual(filters(icp),{industry:{include:icp.industries},headquarters_location:{include:[{country:'IN'}]},headcount:['11-50'],company_type:{include:['privately held']}});
 for(const patch of [{geography:'somewhere'},{company_size:'small'},{target_company_types:'B2B'},{exclusions:'unmapped'}])
   assert.throws(()=>filters({...icp,...patch}),/UNMAPPED/);
});
test('no provider dispatch without a claim',async()=>{
 assert.equal(await processDiscovery({db:{rpc:async name=>{assert.equal(name,'claim_discovery');return {data:null};}},send:assert.fail}),false);
});
test('Hunter request is structured and limited to the reserved page',async()=>{
 const send=hunterTransport({key:'fixture',fetcher:(url,options)=>{
   assert.equal(url.pathname,'/v2/discover');
   assert.equal(options.method,'POST');
   assert.deepEqual(JSON.parse(options.body),{...filters(icp),limit:25,offset:50});
 }});
 await send({kind:'discover',limit:25,offset:50},filters(icp));
});
test('transport loss is uncertain, explicit rate limit records retry delay, no replay',async()=>{
 for(const rate of [false,true]){
   let calls=0,received;
   const db={rpc:async(name,args)=>{if(name==='claim_discovery')return {data:{criteria_snapshot:{icp}}};
    if(args.action==='next')return {data:{kind:'discover',op:'op',limit:25}};
    received=args.payload;return {data:null};
   }};
   await processDiscovery({db,send:async()=>{calls++;if(!rate)throw Error();return Response.json({},{status:429,headers:{'retry-after':'12'}});}});
   assert.equal(calls,1);
   assert.equal(received.state,rate?'failed':'uncertain');
   if(rate)assert.equal(received.delay,12);
 }
});
test('role match and dominance, deduplication, maximum three and no arbitrary tie break',()=>{
 const person=n=>({value:n+'@fixture.invalid',first_name:'Test',type:'personal',position:'CEO',seniority:'executive',confidence:n});
 const ranked=rankContacts([person(2),person(4),person(4),person(1),person(3),{...person(9),position:'Other'}],icp.roles);
 assert.deepEqual(ranked.items.map(c=>[c.confidence,c.primary]),[[4,true],[3,false],[2,false]]);
 const tie=rankContacts([person(1),{...person(1),value:'tie@example.invalid'}],icp.roles);
 assert.equal(tie.issue,'RANKING_UNRESOLVED');
 assert.ok(tie.items.every(c=>!c.primary));
});
