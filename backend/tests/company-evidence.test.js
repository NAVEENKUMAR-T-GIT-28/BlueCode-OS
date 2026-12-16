import test from 'node:test';
import assert from 'node:assert/strict';
import {stageCompanyEvidence} from '../src/modules/prospects/services/company-evidence.js';
import {normalizeDiscoveryCandidate} from '../src/modules/prospects/services/discovery-contract.js';
import {evaluateFit,fitWorkflow,scoringVersion} from '../src/ai/runtime/icp-fit.js';
const base={sourceUrl:'https://example.org/about',industry:' Technology '};
test('stages facts without inferring missing fields or verified status',()=>{
 const r=stageCompanyEvidence(base,'actor','2026-12-14');
 assert.deepEqual(r.fields,{industry:'Technology'});assert.equal(r.status,'founder_supplied_unverified');assert.equal(r.suppliedBy,'actor');
});
test('rejects score injection and unsupported fields',()=>assert.throws(()=>stageCompanyEvidence({...base,score:100},'actor')));
test('requires HTTPS citation and facts',()=>{for(const input of [{...base,sourceUrl:'http://example.org'},{sourceUrl:base.sourceUrl},{...base,sourceUrl:'https://user:pass@example.org'}])assert.throws(()=>stageCompanyEvidence(input,'actor'));});
test('bounds input and rejects null bytes',()=>{for(const industry of ['x'.repeat(201),'a\0b',123])assert.throws(()=>stageCompanyEvidence({...base,industry},'actor'));});

const founderBand=company_size=>stageCompanyEvidence({...base,company_size},'actor').fields.company_size;
const providerBand=fields=>normalizeDiscoveryCandidate({domain:'example.org',organization:'Example',...fields}).company_size;

test('only exact supported employee bands are canonicalized before the snapshot',()=>{
 for(const value of ['11-50','11\u201350',' 11 \u2013 50 ','11\u201150','11\u201450']){
   assert.equal(founderBand(value),'11-50');
   assert.equal(providerBand({headcount:value,company_size:'51-200'}),'11-50');
   assert.equal(providerBand({company_size:value}),'11-50');
 }
 for(const other of ['11\u2013200','12\u201350','11-50, 51-200','Unknown','10001+']){
   assert.equal(founderBand(other),other);
   assert.equal(providerBand({headcount:other}),other);
 }
 assert.equal(providerBand({}),null);
 assert.equal(founderBand(null),undefined);
 const label='IT\u2013Services';
 assert.equal(stageCompanyEvidence({...base,industry:label},'actor').fields.industry,label);
});

test('v1 fit gives equivalent employee bands the same 20 points with fixed zero relevance',async()=>{
 assert.equal(fitWorkflow.version,'1');
 assert.equal(scoringVersion,'1');
 const engine={execute:async()=>({output:{businessRelevanceScore:0,confidence:50,reasoning:'Offline scoring fixture',
   status:'evaluated',missingInformation:[],evidenceReferences:['company_description','founder_offering']}})};
 for(const [value,points,total,status] of [['11-50',100,80,'fit_passed'],['11\u201350',100,80,'fit_passed'],['51\u2013200',0,60,'fit_failed']]){
   for(const size of [founderBand(value),providerBand({headcount:value})]){
     const input={company:{industry:'IT',geography:'India',size,type:'private',description:'Example services'},
       criteria:{industry:['IT'],geography:['India'],size:['11-50'],type:['private']},
       exclusions:{industry:[],geography:[],size:[],type:[]},offering:'Example product'};
     const fit=await evaluateFit({input,engine,user:{id:'actor',startupId:'tenant'},operationKey:'offline-band'});
     assert.deepEqual(fit.components,{industry:100,geography:100,size:points,type:100,relevance:0});
     assert.deepEqual([fit.fitScore,fit.threshold,fit.status],[total,70,status]);
   }
 }
});

import {hasMaterialCorrection} from '../src/modules/prospects/services/company-evidence.js';
const effective = {industry:'IT Services',geography:'India',size:'11–50',type:'Privately Held',description:'Example software services'};
test('correction comparator rejects equivalent bands, casing, whitespace and metadata changes',()=>{
 assert.equal(hasMaterialCorrection(effective,{...effective,size:'11-50',industry:' it  services ',sourceUrl:'https://example.org/new',suppliedAt:'later'}),false);
});
test('correction comparator accepts changed effective facts but not incomplete snapshots',()=>{
 assert.equal(hasMaterialCorrection(effective,{...effective,size:'51-200'}),true);
 assert.equal(hasMaterialCorrection(effective,{...effective,description:'Example accounting services'}),true);
 assert.equal(hasMaterialCorrection(effective,{...effective,description:null}),false);
 assert.equal(hasMaterialCorrection(null,effective),false);
});

import {effectiveRecoveryFacts} from '../src/modules/prospects/services/company-evidence.js';
test('synthetic correction is scoped to exact source, domain, job and citation',()=>{
 const p={id:'p',domain:'p.invalid',source:'dev-gmail-delivery-test-v1'};
 const item={observation:{domain:p.domain,source:'Synthetic test',operation:'test-recipient:j',industry:'old',description:'old'},company_type:'old'};
 const evidence={sourceUrl:'https://example.invalid/synthetic',fields:{industry:'new',description:'new',company_type:'new'}};
 const result=effectiveRecoveryFacts(p,item,evidence,'j');
 assert.equal(result.synthetic,true);assert.equal(result.company.description,'Synthetic test. new');assert.equal(result.company.industry,'new');
 for(const [prospect,record,ev,job] of [[{...p,source:'Hunter'},item,evidence,'j'],[p,item,evidence,'other'],[p,item,{...evidence,sourceUrl:'https://example.org/'},'j'],[p,{...item,observation:{...item.observation,domain:'other.invalid'}},evidence,'j']]){
  const result=effectiveRecoveryFacts(prospect,record,ev,job);assert.equal(result.synthetic,false);assert.equal(result.company.industry,'old');
 }
});
