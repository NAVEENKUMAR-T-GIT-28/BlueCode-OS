import test from 'node:test';
import assert from 'node:assert/strict';
import { trackedDestination, recordObservation } from '../src/modules/outreach/services/tracking.js';

test('tracking accepts only canonical indices into stored link arrays', () => {
  const url = 'https://example.org/path?q=1';
  assert.equal(trackedDestination([url], '0'), url);
  for (const index of ['00','01','-1','1','1.0','10000','0\n',0]) assert.equal(trackedDestination([url], index), null);
  for (const links of [null, url, {0:url}, []]) assert.equal(trackedDestination(links, '0'), null);
  for (const value of ['javascript:alert(1)','//example.org','https://user:pass@example.org','https://example.org/\r\n','https://example.org/\t','https://example.org/\\x','https://']) assert.equal(trackedDestination([value], '0'), null);
});

test('observation failures are isolated and diagnostics contain no private values', async () => {
  const rows = [], warnings = [];
  const message = {id:'fixture-id'};
  await recordObservation(message, '0', 'https://example.org/private?token=secret', row => rows.push(row));
  await recordObservation(message, null, null, row => rows.push(row));
  assert.deepEqual(rows, [{message_id:'fixture-id',event_key:'click:0',kind:'CLICKED',excerpt:'example.org'}, {message_id:'fixture-id',event_key:'open',kind:'OPENED',excerpt:null}]);
  for (const index of ['0',null]) await recordObservation(message,index,index===null?null:'https://example.org',async()=>{throw Error('private token');}, warning=>warnings.push(warning));
  assert.deepEqual(warnings, ['TRACKING_OBSERVATION_WRITE_FAILED','TRACKING_OBSERVATION_WRITE_FAILED']);
});
