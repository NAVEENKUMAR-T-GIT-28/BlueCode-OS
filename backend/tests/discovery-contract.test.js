import test from 'node:test';
import assert from 'node:assert/strict';
import { discoveryRequest, normalizeDiscoveryCandidate, rejectLegacyDiscovery } from '../src/modules/prospects/services/discovery-contract.js';
const input = { icpId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', idempotencyKey: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', batchSize: 50 };
test('approved batch sizes and remaining cap', () => {
  for (const batchSize of [25,50,100]) assert.equal(discoveryRequest({...input,batchSize}, 200).effectiveCount,batchSize);
  assert.equal(discoveryRequest(input,35).effectiveCount,35);
  assert.equal(discoveryRequest(input,35).requestedCount,50);
});
test('rejects legacy, malformed and client-owned allowance fields', () => {
  for (const value of [null, {}, {...input,batchSize:20}, {...input,batchSize:'50'}, {...input,icpId:'bad'}, {...input,idempotencyKey:1}, {...input,remaining:100}, {...input,domain:'example.com'}]) {
    assert.throws(() => discoveryRequest(value,100), {status:400});
  }
});
test('unknown and exhausted allowances fail closed', () => {
  for (const value of [undefined,null,-1,NaN,1.5,'100']) assert.throws(() => discoveryRequest(input,value), {status:503});
  assert.throws(() => discoveryRequest(input,0), {status:429});
});
test('normalizes observed evidence without generating scores or missing facts', () => {
  assert.deepEqual(normalizeDiscoveryCandidate({domain:' EXAMPLE.COM ',organization:' Example ',industry:'Software'}), {domain:'example.com',company:'Example',industry:'Software',location:null,company_size:null,source:'Hunter'});
  for (const raw of [null,{}, {domain:'https://example.com',organization:'Example'}, {domain:'example.com'}]) assert.equal(normalizeDiscoveryCandidate(raw),null);
});
test('legacy dispatch is explicitly unavailable', () => {
  assert.throws(rejectLegacyDiscovery, {status:503,code:'DISCOVERY_INTEGRATION_PENDING'});
});
