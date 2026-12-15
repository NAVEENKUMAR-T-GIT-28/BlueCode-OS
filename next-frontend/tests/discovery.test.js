import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canSearch,companyFitFields,mappingPause,retireMappingPause,searchQuantity} from '../src/features/discovery/discoveryProfiles.mjs';
import {api} from '../src/shared/api/client.js';
test('discovery requires exact approved revision',()=>{assert.equal(canSearch({is_approved:true,approved_at:'a',updated_at:'b'}),false);assert.equal(canSearch({is_approved:true,approved_at:'a',updated_at:'a'}),true);});
test('missing evidence stays unknown',()=>{assert.equal(companyFitFields({industry:'IT'}).filter(f=>f.value===null).length,4);});
test('local provider ceiling is distinct from reservation',()=>assert.deepEqual(searchQuantity({effectiveCount:25,discovered:10},10),{maximum:10,capped:true}));
test('mapping pause cannot retire after provider work',async()=>{const p={id:'p',approved_at:'r'},j={jobId:'j',icpId:'p',revision:'r',status:'paused',reason:'UNMAPPED_CRITERIA',discovered:0,evaluated:0,qualified:0,searched:0};assert.ok(mappingPause(j,p));await assert.rejects(retireMappingPause(j,p,async()=>({...j,discovered:1}),()=>assert.fail('cancel called')));});
