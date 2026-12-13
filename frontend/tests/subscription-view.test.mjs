import test from 'node:test';
import assert from 'node:assert/strict';
import {periodDays,periodMatches,cancellationMessage} from '../src/pages/subscriptionView.js';
test('remaining days round up and never go negative',()=>{
 assert.equal(periodDays('2026-12-14T00:00:00Z',Date.parse('2026-12-13T23:59:00Z')),1);
 assert.equal(periodDays('2026-12-14T00:00:00Z',Date.parse('2026-12-14T00:00:00Z')),0);
 assert.equal(periodDays('invalid'),null);
});
test('usage belongs to displayed active period',()=>{
 const sub={started_at:'2026-12-01T00:00:00Z',ends_at:'2027-01-01T00:00:00Z'};
 const usage={active:true,periodStart:sub.started_at,periodEnd:sub.ends_at};
 assert.equal(periodMatches(sub,usage),true);
 assert.equal(periodMatches(sub,{...usage,periodEnd:'2027-02-01T00:00:00Z'}),false);
 assert.equal(periodMatches(sub,{...usage,active:false}),false);
});
test('trial and paid cancellation have distinct consequences',()=>{
 assert.match(cancellationMessage({plan_code:'trial'}),/immediately/);
 assert.match(cancellationMessage({plan_code:'pro'}),/continues/);
});
