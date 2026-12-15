import {followupVectors} from './followup-vectors.js';
import {test} from 'node:test';
import {ownershipReply} from './ai-claim-fixture.js';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {draftEngine,generationRequest} from '../src/ai/runtime/outreach.js';
test('strict outreach batch and server context',()=>{
 const item={evaluationId:randomUUID(),contactId:randomUUID()};
 for(const n of [0,1,10,11])assert.equal(generationRequest.safeParse({requestKey:randomUUID(),selections:Array.from({length:n},()=>({evaluationId:randomUUID(),contactId:randomUUID()}))}).success,n===1||n===10);
 assert.equal(generationRequest.safeParse({requestKey:randomUUID(),selections:[item],tenant:'override'}).success,false);
 const valid={requestKey:randomUUID(),selections:[item]};
 for(const duplicate of [item,{...item,evaluationId:item.evaluationId.toUpperCase(),contactId:randomUUID()},
   {evaluationId:randomUUID(),contactId:item.contactId.toUpperCase()}])
  assert.equal(generationRequest.safeParse({...valid,selections:[item,duplicate]}).success,false);
 assert.equal(generationRequest.safeParse({...valid,instructions:' '.repeat(1501)}).success,false);
 assert.equal(generationRequest.safeParse({...valid,instructions:'x'.repeat(1500)}).success,true);
});
test('draft runtime reserves and records tokens, rejects unknown evidence, header injection and extra fields',async()=>{
 const context={company:'Fixture',position:'CEO',product:'Test',settings:{callToAction:'reply'},evidence:{company:'Fixture'}};
 const content={subject:'Hello',body:'Text',personalizationReason:'Test',evidenceReferences:['company'],callToAction:'reply',warnings:[]};
 const calls=[];
 const db={rpc:async(name,args)=>{calls.push(args);return {data:ownershipReply(name)};}};
 const provider={name:'ollama',model:'fixture',generate:async()=>({provider:'ollama',model:'fixture',content,usage:{inputTokens:2,outputTokens:3}})};
 const engine=draftEngine(db,context,{provider,observability:{record:async()=>true}});
 const execute=(input=context)=>engine.execute({user:{id:'a',startupId:'s'},operationKey:randomUUID(),workflowId:'outreach.generate',input});
 await assert.rejects(execute({...context}),/AI_INVALID_INPUT/);
 assert.equal(calls.length,0);
 assert.equal((await execute()).output.subject,'Hello');
 assert.equal(calls[2].receipt.totalTokens,5);
 for(const change of [{subject:'Hi\r\nCc: x'},{evidenceReferences:['unknown']},{send:true},{body:'https://bad.invalid'},
   {subject:'Hello\tthere'},{subject:'Hi\ud800'},{body:'Text\x00'},{body:'Text\ud800'},
   {personalizationReason:'Test\x0b'},{warnings:['Warning\x00']},{body:' '+ 'x'.repeat(20000)},
   {personalizationReason:'x'.repeat(20000)+' '},{warnings:[' '+'x'.repeat(20000)]}]){
  const original={...content};Object.assign(content,change);
  await assert.rejects(execute(),/AI_INVALID_RESPONSE/);
  assert.equal(calls.at(-1).final_state,'failed');
  assert.equal(calls.at(-1).receipt.totalTokens,5);
  for(const key of Object.keys(change))delete content[key];
  Object.assign(content,original);
 }
});

test('follow-up output length is rejected before successful settlement, never truncated',async()=>{
 const context={company:'Fixture',position:'CEO',product:'Test',settings:{callToAction:'reply'},evidence:{company:'Fixture'},prior:[{subject:'Hello',body:'Sent'}]};
 const content={subject:'Hello',body:'x'.repeat(10000),personalizationReason:'Test',evidenceReferences:['company'],callToAction:'reply',warnings:[]};
 const calls=[];
 const db={rpc:async(name,args)=>{calls.push(args);return {data:ownershipReply(name)};}};
 const provider={name:'ollama',model:'fixture',generate:async()=>({provider:'ollama',model:'fixture',content,usage:{inputTokens:2,outputTokens:3}})};
 const engine=draftEngine(db,context,{provider,observability:{record:async()=>true}});
 const execute=()=>engine.execute({user:{id:'a',startupId:'s'},operationKey:randomUUID(),workflowId:'outreach.generate',input:context});
 assert.equal((await execute()).output.body.length,10000);
 content.body+='x';
 await assert.rejects(execute(),/AI_INVALID_RESPONSE/);
 assert.equal(calls.at(-1).final_state,'failed');
 for(const [valid,value] of followupVectors){
  Object.assign(content,value);
  if(valid)assert.deepEqual((await execute()).output,value);
  else {
   await assert.rejects(execute(),/AI_INVALID_RESPONSE/);
   assert.equal(calls.at(-1).final_state,'failed');
   assert.equal(calls.at(-1).receipt.totalTokens,5);
  }
 }
});

test('workspace imports cannot assert AI provenance on manual drafts',async()=>{
 const {outreachToDb}=await import('../src/modules/workspace/shared/workspaceMap.js');
 const {row}=outreachToDb({subject:'Manual',body:'Preserve',draftModel:'fixture',draftProvider:'ollama',
   draftGeneratedAt:'2026-01-01T00:00:00Z'});
 assert.equal(row.body,'Preserve');
 for(const k of ['draft_provider','draft_model','draft_generated_at'])assert.equal(Object.hasOwn(row,k),false);
});

 test('draft evidence schema enumerates exact server keys and preserves rejection',async()=>{
  for(const prior of [undefined,[{subject:'Hello',body:'Sent'}]]){
   const context={company:'Fixture',position:'CEO',product:'Test',settings:{callToAction:'reply'},evidence:{company:'Fixture',product:'Test'},prior};
   const keys=prior?['company']:['company','product'];
   const content={subject:'Hello',body:'Text',personalizationReason:'Test',evidenceReferences:keys,callToAction:'reply',warnings:[]};
   const calls=[];
   const db={rpc:async(name,args)=>{calls.push(args);return {data:ownershipReply(name)};}};
   const provider={name:'ollama',model:'fixture',generate:async({prompt,schema})=>{
    assert.deepEqual(schema.properties.evidenceReferences.items.enum,keys);
    assert.ok(prompt.includes(JSON.stringify(keys)));
    return {provider:'ollama',model:'fixture',content,usage:{inputTokens:2,outputTokens:3}};
   }};
   const engine=draftEngine(db,context,{provider,observability:{record:async()=>true}});
   const execute=()=>engine.execute({user:{id:'a',startupId:'s'},operationKey:randomUUID(),workflowId:'outreach.generate',input:context});
   assert.deepEqual((await execute()).output.evidenceReferences,keys);
   content.evidenceReferences=[];
   assert.deepEqual((await execute()).output.evidenceReferences,[]);
   content.evidenceReferences=[prior?'product':'Fixture'];
   await assert.rejects(execute(),/AI_INVALID_RESPONSE/);
   assert.equal(calls.at(-1).final_state,'failed');
  }
 });
