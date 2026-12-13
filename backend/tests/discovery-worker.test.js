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

test('malformed contact entries do not discard valid observed contacts',()=>{
 const valid={value:'ceo@fixture.invalid',first_name:'Test',type:'personal',position:'CEO',seniority:'executive',confidence:90};
 assert.deepEqual(rankContacts([null,undefined,42,[],valid],icp.roles),rankContacts([valid],icp.roles));
});

test('malformed email cannot displace a valid primary or create a tie',()=>{
 const valid={value:' Test@Example.invalid ',first_name:'Test',position:'CEO',type:'personal',seniority:'senior',confidence:70};
 for(const value of ['no-domain','a@@example.org','bad name@example.org','bad\u0000@example.org']){
   const r=rankContacts([{...valid,value,confidence:100,seniority:'executive'},valid],icp.roles);
   assert.deepEqual(r.items.map(i=>[i.email,i.primary]),[['test@example.invalid',true]]);
 }
});
test('broken snapshot filters and unsupported region identifiers cannot widen discovery',()=>{
 for(const patch of [{industries:'IT'},{industries:[' ']},{geography:'EU'},{target_company_types:['B2B']},{exclusions:['Retail']}])
   assert.throws(()=>filters({...icp,...patch}),/UNMAPPED_CRITERIA/);
});
async function operation(task,send,pricing){
 let received,issued=false;
 const db={rpc:async(name,args)=>{
   if(name==='claim_discovery')return {data:{criteria_snapshot:{icp}}};
   if(args.action==='next'){
     if(issued)return {data:null};
     issued=true;
     return {data:{op:'request',...task}};
   }
   assert.equal(args.action,'receipt');
   received=args.payload;
   return {data:null};
 }};
 await processDiscovery({db,send,pricing,paginate:true});
 return received;
}
test('missing or malformed credit measurements cannot become a free contact search',async()=>{
 for(const credits_used of [undefined,[],[0],-1,'1e2','9'.repeat(400)]){
   const r=await operation({kind:'domain-search',domain:'example.org'},async()=>Response.json({
     data:{domain:'example.org',emails:[]},meta:{credits_used}}),{maxInr:4,actual:c=>Number(c)});
   assert.equal(r.state,'confirmed');
   assert.equal(r.credits,null);
   assert.equal(r.cost,null);
 }
});
test('Discover separates empty, incomplete, malformed and oversized pages without inventing evidence',async()=>{
 const good={domain:' Example.org ',organization:'Observed',country:'IN',description:'bad\u0000text'};
 const page=data=>operation({kind:'discover',limit:2,offset:0},async()=>Response.json({data,meta:{results:4}}));
 const empty=await page([]);
 assert.equal(empty.state,'confirmed');
 assert.deepEqual(empty.items,[]);
 for(const value of [null,{},[good,good,good]])assert.equal((await page(value)).state,'uncertain');
 const partial=await page([good,null]);
 assert.equal(partial.items.length,1);
 assert.equal(partial.items[0].location,'India');
 assert.equal(partial.items[0].company_type,null);
 assert.equal(partial.items[0].description,null);
 assert.equal(partial.more,true);
});
test('a lost receipt write retries only the same operation, never the provider',async()=>{
 let sends=0,step=0;
 const receipts=[];
 const db={rpc:async(name,args)=>{
   if(name==='claim_discovery')return {data:{criteria_snapshot:{icp}}};
   if(args.action==='next')return {data:step++===0?{op:'one',kind:'discover',limit:25}:null};
   receipts.push(structuredClone(args.payload));
   if(receipts.length===1)throw Error('lost before commit');
   return {data:null};
 }};
 await processDiscovery({db,send:async()=>{sends++;return Response.json({data:[]});}});
 assert.equal(sends,1);
 assert.equal(receipts.length,2);
 assert.deepEqual(receipts[0],receipts[1]);
});
