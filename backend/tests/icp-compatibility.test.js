import test from 'node:test';
import assert from 'node:assert/strict';
import {projectFitCriteria} from '../src/infrastructure/providers/hunter/criteria.js';
import {industryMapper} from '../src/infrastructure/providers/hunter/industries.js';
import {fitOfferingError} from '../src/ai/runtime/icp-fit.js';
const profile={industries:['Technology'],roles:['Founder'],geography:'India',company_size:'11-50',target_company_types:'privately held'};
const mapper=industryMapper(['Technology, Information and Internet']);
test('compatible ICP projects without changing approved input',()=>{
 const before=structuredClone(profile);
 assert.deepEqual(projectFitCriteria(profile,mapper).filters.headcount,['11-50']);
 assert.deepEqual(profile,before);
});
for(const [field,value] of [['company_size','11-50, 51-200'],['company_size','11–50'],['target_company_types',''],['target_company_types','Growing companies seeking more customers'],['industries',['Unknown']],['geography','India and Japan'],['exclusions','Competitors']]){
 test('reject incompatible '+field+' '+value,()=>assert.throws(()=>projectFitCriteria({...profile,[field]:value},mapper),e=>e.field===field));
}
test('offering boundary includes newline',()=>{
 assert.equal(fitOfferingError('a'.repeat(598),'b'),null);
 assert.ok(fitOfferingError('a'.repeat(599),'b'));
});
