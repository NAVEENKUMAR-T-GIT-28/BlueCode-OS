import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resultPath,canChoosePrimary,canPrepareOutreach,choosePrimary} from '../src/features/discovery/discoveryProfiles.mjs';
const contact={id:'c',email:'test@example.invalid',primary:false};
const row={id:'p',icp_id:'i',evaluation_id:'e',current_revision:true,contacts:[contact]};
test('lead and contact reads use scoped projections',()=>{
 assert.equal(resultPath({view:'leads',icpId:'i'}),'/leads?q=&page=1&limit=25&icpId=i');
 assert.equal(resultPath({view:'decision-makers',companyId:'p',icpId:'i'}),'/prospects/p/decision-makers?q=&page=1&limit=25&icpId=i');
 assert.equal(resultPath({view:'decision-makers'}),'/decision-makers?q=&page=1&limit=25');
});
test('historical or unrelated contacts cannot become primary or prepare outreach',()=>{
 assert.ok(canChoosePrimary(row,contact));assert.ok(canPrepareOutreach(row,contact));
 for(const r of [{...row,current_revision:false},{...row,contacts:[]},{...row,evaluation_id:null}]){assert.equal(canChoosePrimary(r,contact),false);assert.equal(canPrepareOutreach(r,contact),false);}
});
test('primary mutation preserves evaluation binding and requires confirmation',async()=>{
 await choosePrimary(row,contact,async(...args)=>{assert.deepEqual(args,['/decision-makers/c','PATCH',{primary:true,evaluationId:'e'}]);return {primary:true};});
 await assert.rejects(choosePrimary(row,contact,async()=>({})),/not confirmed/);
 await assert.rejects(choosePrimary({...row,current_revision:false},contact,()=>assert.fail('mutation dispatched')),/eligible/);
});
