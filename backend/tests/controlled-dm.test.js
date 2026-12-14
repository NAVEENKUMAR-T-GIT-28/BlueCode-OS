import test from 'node:test';
import assert from 'node:assert/strict';
import {controlledHunter} from '../scripts/founder-providers.mjs';
import {findDecisionMakers} from '../src/modules/prospects/services/controlled-dm.js';
const config={HUNTER_API_KEY:'fixture',Hunter_Lock_Key:'false',HUNTER_DM_PRICING_APPROVED:'true',
 HUNTER_DM_CREDIT_UNIT:'fixture',HUNTER_DM_INR_PER_CREDIT:'1.25',HUNTER_DM_MAX_INR:'5'};
const env={BC_HOSTED_RC:'1',BC_HUNTER_10:'0',BC_HUNTER_DM:'1'};
const user={role:'owner',startupId:'sid',id:'uid'};
const grant=()=>controlledHunter(env,config,{});
test('DM default locked, explicit verified pricing and exclusive permissions',async()=>{
 assert.equal(controlledHunter({},config,{}),undefined);
 for(const key in config)assert.equal(controlledHunter(env,{...config,[key]:''},{}),undefined);
 for(const value of ['0','-1','NaN','1e4','0.001'])assert.equal(controlledHunter(env,{...config,HUNTER_DM_MAX_INR:value},{}),undefined);
 assert.throws(()=>controlledHunter({...env,BC_HUNTER_10:'1'},config,{}));
 await assert.rejects(findDecisionMakers({user}),{status:423});
 await assert.rejects(findDecisionMakers({user:{...user,role:'member'},control:grant()}),{status:403});
});
test('one exact request only for the authorized provider domain, no redirects or pagination',()=>{
 const c=grant(), url=new URL('https://api.hunter.io/v2/domain-search?domain=podiumsys.com&type=personal&limit=10');
 assert.equal(c.authorize(url,'GET'),false);
 c.arm();
 for(const bad of [url.href+'&offset=1',url.href.replace('10','11'),url.href.replace('podiumsys','other')])
   assert.equal(c.authorize(new URL(bad),'GET'),false);
 assert.equal(c.authorize(url,'POST'),false);
 assert.equal(c.authorize(url,'GET'),true);
 assert.equal(c.authorize(url,'GET'),false);
});
test('controlled receipt ranks exact personal role matches, strips unrelated domains, replay cannot fetch',async()=>{
 const control=grant(),domain=control.domain;
 let reserved=false, sent=0, receipt;
 const db={async rpc(name,args){
   assert.equal(name,'controlled_domain_search');assert.equal(args.sid,user.startupId);
   if(args.ticket){receipt=args.payload;return {data:{status:'confirmed',count:receipt.items.length}};}
   if(reserved)return {data:{status:'confirmed',count:3}};
   reserved=true;return {data:{status:'reserved',domain,roles:['Founder','CEO','HR Manager'],ticket:'t',op:'hunter:dm:e'}};
 }};
 const fetcher=async(url,init)=>{
   sent++;assert.equal(control.authorize(url,init.method),true);assert.equal(init.redirect,'error');
   const emails=['Founder','CEO','HR Manager','CTO','CEO','CEO'].map((position,i)=>({type:i===4?'generic':'personal',
    position,first_name:'Example',value:'a'+i+'@'+(i===5?'unrelated.invalid':domain),confidence:90-i,seniority:'executive'}));
   return Response.json({data:{domain,emails}},{headers:{'X-Credits-Used':'1','X-Credits-Unit':'fixture'}});
 };
 const opts={user,pid:'p',eid:'e',control,fetcher,db};
 await findDecisionMakers(opts);await findDecisionMakers(opts);
 assert.equal(sent,1);assert.deepEqual(receipt.items.map(x=>x.position),['Founder','CEO','HR Manager']);
 assert.equal(receipt.credits,'1');assert.equal(receipt.unit,'fixture');
});
test('lost provider response, oversized response and lost reservation acknowledgment never auto-retry',async()=>{
 for(const mode of ['lost','oversize','reservation']){
   const control=grant();let sent=0;
   const db={async rpc(_,args){
     if(mode==='reservation')throw Error();
     if(args.ticket)return {data:{status:args.payload.state}};
     return {data:{status:'reserved',domain:control.domain,roles:['CEO'],ticket:'t',op:'hunter:dm:e'}};
   }};
   const task=findDecisionMakers({user,pid:'p',eid:'e',control,db,fetcher:async()=>{
     sent++;if(mode==='lost')throw Error();
     return Response.json({data:{domain:control.domain,emails:Array(11).fill({})}});
   }});
   if(mode==='reservation')await assert.rejects(task,{status:503});
   else assert.equal((await task).status,'uncertain');
   assert.equal(sent,mode==='reservation'?0:1);
 }
});

test('shared capacity exhaustion cannot dispatch or disclose commercial values',async()=>{
 const control=grant();
 const result=await findDecisionMakers({user,pid:'p',eid:'e',control,fetcher:assert.fail,
   db:{rpc:async()=>({error:{code:'P0045',message:'internal capacity'}})}});
 assert.deepEqual(result,{status:'SERVICE_LIMIT_REACHED'});
 assert.equal(controlledHunter(env,{...config,HUNTER_DM_INR_PER_CREDIT:'2.50',HUNTER_DM_MAX_INR:'2.50',HUNTER_DM_PRICING_APPROVED:'false'},{}),undefined);
});

// Hunter v2 Domain Search fixtures. No network and no stored customer data.
const domain='example.org';
const page=(n,total=n)=>({
 data:{domain,organization:'Example',emails:Array.from({length:n},(_,i)=>({
   value:'person'+i+'@'+domain,type:'personal',first_name:'Person',last_name:String(i),
   position:['CEO','Founder','HR Manager','Founder','Chief Executive Officer'][i]??'Developer',
   confidence:98-i,seniority:'executive',sources:[],verification:{status:'valid'}}))},
 meta:{results:total,results_approximate:false,limit:10,offset:0,params:{domain,type:'personal'}}
});
async function readPage(body,headers={}){
 const {receive}=await import('../src/modules/prospects/services/discovery-worker.js');
 return receive({kind:'domain-search',controlled:true,domain,limit:10,creditUnit:'credit'},
   null,{roles:['CEO','Founder','HR Manager']},async()=>Response.json(body,{headers}),null,false);
}
test('headerless Domain Search keeps the returned page, total and exact ranked subset separate',async()=>{
 const body=page(10,10000);body.meta.results_approximate=true;
 const r=await readPage(body);
 assert.deepEqual([r.state,r.returned,r.available,r.approximate,r.credits,r.billingSource],['confirmed',10,10000,true,null,'unmetered']);
 assert.deepEqual(r.items.map(i=>i.position),['CEO','Founder','HR Manager']);
 const unmatched=page(1);unmatched.data.emails[0].position='Acting CEO';
 const noRole=await readPage(unmatched);
 assert.equal(noRole.items.length,0);assert.equal(noRole.credits,null);
});
test('documented empty page and unsupported domain are zero only with evidence',async()=>{
 for(const d of [domain,null]){
   const body=page(0);body.data.domain=d;
   const r=await readPage(body);
   assert.deepEqual([r.state,r.credits,r.billingSource,r.returned,r.available],['confirmed','0','empty',0,0]);
 }
});
test('malformed or conflicting Domain Search responses remain uncertain',async()=>{
 const wrong=page(1);wrong.meta.params.domain='wrong.example';
 const fake=page(1);fake.data.emails=[{}];
 const ambiguous=page(1);ambiguous.meta.credits_used=1;
 for(const body of [wrong,fake,ambiguous,page(0,2),page(2,1),page(11),{data:{domain,emails:[]}},null]){
   const r=await readPage(body);assert.equal(r.state,'uncertain');assert.equal(r.credits,null);
 }
 assert.equal((await readPage(page(1),{'X-Credits-Used':'1','X-Credits-Unit':'verification'})).state,'uncertain');
});
test('measured zero repeat and measured one are independent of eligible contacts',async()=>{
 for(const used of ['0','1']){
   const r=await readPage(page(1),{'X-Credits-Used':used,'X-Credits-Unit':'credit'});
   assert.deepEqual([r.billingSource,r.credits,r.unit],['header',used,'credit']);
 }
});
