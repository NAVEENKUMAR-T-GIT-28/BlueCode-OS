import test from 'node:test';
import assert from 'node:assert/strict';
import {fitOfferingError,evaluateFit,validateFitOutput,fitConfig,fitWorkflow} from '../src/ai/runtime/icp-fit.js';
import {createEngine} from '../src/ai/runtime/engine.js';
const input={criteria:{industry:['IT'],geography:['India'],size:['11-50'],type:['B2B']},company:{industry:'it',geography:'India',size:'11-50',type:'B2B',description:'Builds software'},offering:'Website services',exclusions:{industry:[],geography:[],size:[],type:[]}};
const output={businessRelevanceScore:80,confidence:85,reasoning:'Possible relevance',evidenceReferences:['company_description','founder_offering'],missingInformation:[],status:'evaluated'};
function setup(content=output){const calls=[];const engine=createEngine({provider:{name:'ollama',model:'qwen3:4b',generate:async()=>{calls.push('generate');return {content,model:'qwen3:4b',provider:'ollama',usage:{inputTokens:10,outputTokens:5}};}},accounting:{reserve:async()=>{calls.push('reserve');return {token:'test'};},dispatch:async()=>calls.push('dispatch'),complete:async()=>calls.push('confirmed'),settle:async(u,r)=>calls.push(r.state)},observability:{record:async()=> 'delivered'}});return {calls,run:(x=input)=>evaluateFit({engine,user:{id:'actor',startupId:'tenant'},operationKey:'fit-1',input:x})};}
test('weighted score computed by backend and accounting ordered',async()=>{const {run,calls}=setup();const r=await run();assert.equal(r.fitScore,96);assert.equal(r.status,'fit_passed');assert.deepEqual(calls,['reserve','dispatch','generate','confirmed']);assert.equal(r.aiReceipt.usage.totalTokens,15);});
test('threshold inclusive and below threshold fails',async()=>{const x=structuredClone(input);x.company.industry='other';assert.equal((await setup({...output,businessRelevanceScore:100}).run(x)).fitScore,70);assert.equal((await setup({...output,businessRelevanceScore:100}).run(x)).status,'fit_passed');assert.equal((await setup({...output,businessRelevanceScore:99.9}).run(x)).status,'fit_failed');});
test('confirmed exclusion short circuits even with missing evidence',async()=>{const x=structuredClone(input);x.exclusions.industry=['IT'];x.company.description=null;const {run,calls}=setup();assert.equal((await run(x)).status,'fit_failed');assert.deepEqual(calls,[]);});
test('unknown and unconstrained criteria do not award points',async()=>{for(const x of [ {...input,company:{...input.company,size:null}}, {...input,criteria:{...input.criteria,type:[]}}]){const {run,calls}=setup();const r=await run(x);assert.equal(r.status,'insufficient_data');assert.equal(r.fitScore,null);assert.deepEqual(calls,[]);}});
test('unknown AI evidence or extra keys rejected and settled failed',async()=>{for(const content of [{...output,evidenceReferences:['invented']},{...output,extra:1},{...output,businessRelevanceScore:101}]){const {run,calls}=setup(content);await assert.rejects(run(),/AI_INVALID_RESPONSE/);assert.deepEqual(calls,['reserve','dispatch','generate','failed']);}});
test('AI insufficient evidence stays null',async()=>{const r=await setup({...output,status:'insufficient_data',businessRelevanceScore:null,confidence:null,missingInformation:['Need description detail']}).run();assert.equal(r.fitScore,null);assert.equal(r.status,'insufficient_data');});
test('fit generation binds each status to its scores and rejects a contradictory receipt',async()=>{
 const branches=fitWorkflow.schema.oneOf;
 assert.deepEqual(branches.map(b=>b.properties.status.enum),[['evaluated'],['insufficient_data']]);
 for(const [i,branch] of branches.entries()){
   assert.deepEqual([...branch.required].sort(),Object.keys(output).sort());
   assert.equal(branch.additionalProperties,false);
   for(const key of ['businessRelevanceScore','confidence']){
     assert.deepEqual(branch.properties[key],i===0?{type:'number',minimum:0,maximum:100}:{type:'null'});
   }
   assert.equal(branch.properties.missingInformation.minItems,i);
 }
 for(const invalid of [{...output,status:'insufficient_data',missingInformation:['Detail']},{...output,confidence:null}]){
   const {run,calls}=setup(invalid);
   await assert.rejects(run(),/AI_INVALID_RESPONSE/);
   assert.deepEqual(calls,['reserve','dispatch','generate','failed']);
 }
});
test('production and unapproved threshold fail closed',()=>{assert.throws(()=>fitConfig({NODE_ENV:'production'}));assert.throws(()=>fitConfig({AI_ICP_FIT_THRESHOLD:'60'}));assert.throws(()=>fitConfig({AI_QUALIFICATION_MODE:'full'}));assert.equal(validateFitOutput({...output,confidence:NaN}),false);});

test('direct scorer rejects caller configuration and enforces the server environment',async()=>{
 const saved=process.env.NODE_ENV;
 try {
   process.env.NODE_ENV='production';
   await assert.rejects(evaluateFit({input,env:{NODE_ENV:'test'}}),/AI_INVALID_INPUT/);
   await assert.rejects(setup().run(),/AI_FIT_CONFIGURATION_ERROR/);
 } finally {
   if(saved===undefined)delete process.env.NODE_ENV;
   else process.env.NODE_ENV=saved;
 }
});

test('offering includes the snapshot separator and never truncates',()=>{
 assert.equal(fitOfferingError(' a ','x'.repeat(598)),null);
 assert.match(fitOfferingError('a','x'.repeat(599)),/601 of 600/);
 assert.match(fitOfferingError(null,'x'),/both/);
});

 test('fit prompt identifies evidence keys and distinguishes hypothetical relevance from verification',()=>{
 const prompt=fitWorkflow.prompt(input);
 assert.match(prompt,/Evidence IDs are the JSON keys company_description, founder_offering, and icp_criteria/);
 assert.match(prompt,/never treat it as verified real-world evidence/);
 assert.match(prompt,/insufficient_data and null scores/);
 });
