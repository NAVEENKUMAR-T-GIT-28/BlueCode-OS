import test from 'node:test';
import assert from 'node:assert/strict';
import {stageCompanyEvidence} from '../src/modules/prospects/services/company-evidence.js';
const base={sourceUrl:'https://example.org/about',industry:' Technology '};
test('stages facts without inferring missing fields or verified status',()=>{
 const r=stageCompanyEvidence(base,'actor','2026-12-14');
 assert.deepEqual(r.fields,{industry:'Technology'});assert.equal(r.status,'founder_supplied_unverified');assert.equal(r.suppliedBy,'actor');
});
test('rejects score injection and unsupported fields',()=>assert.throws(()=>stageCompanyEvidence({...base,score:100},'actor')));
test('requires HTTPS citation and facts',()=>{for(const input of [{...base,sourceUrl:'http://example.org'},{sourceUrl:base.sourceUrl},{...base,sourceUrl:'https://user:pass@example.org'}])assert.throws(()=>stageCompanyEvidence(input,'actor'));});
test('bounds input and rejects null bytes',()=>{for(const industry of ['x'.repeat(201),'a\0b',123])assert.throws(()=>stageCompanyEvidence({...base,industry},'actor'));});
