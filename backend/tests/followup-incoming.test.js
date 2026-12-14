import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyIncoming } from '../src/modules/outreach/services/message.js';

const original = {gmail_id:'sent',recipient:'person@example.org'};
const from = {name:'From',value:original.recipient};
const incoming = headers => ({id:'incoming',internalDate:'1000',payload:{headers}});

test('ambiguous incoming headers cannot hide a human reply', () => {
  for (const headers of [
    [from,{name:'FROM',value:'alias@example.org'}],
    [from,{name:'Auto-Submitted',value:'no'},{name:'auto-submitted',value:'auto-replied'}],
    [from,{name:'Subject',value:'Hello'},{name:'subject',value:'Out of office'}],
    [from,null], [from,{name:'Auto-Submitted',value:123}], null
  ]) assert.throws(() => classifyIncoming(incoming(headers),original), /Ambiguous/);
  assert.equal(classifyIncoming(incoming([from]),original).kind,'REPLIED');
});

test('automatic reply token must be complete', () => {
  for (const value of ['auto-replied','auto-generated; owner=fixture'])
    assert.equal(classifyIncoming(incoming([from,{name:'Auto-Submitted',value}]),original),null);
  assert.throws(() => classifyIncoming(incoming([from,{name:'Auto-Submitted',value:'auto-replied-invalid'}]),original), /Ambiguous/);
});
