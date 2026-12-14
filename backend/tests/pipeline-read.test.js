import test from 'node:test';
import assert from 'node:assert/strict';
import {pipelineSummary,pipelineFilter,applyPipelineFilter} from '../src/modules/founder/pipeline.js';

test('pipeline summary masks unsupported meetings without changing workspace counts',()=>{
  const summary={positiveReplies:12,bookingLinksSent:5,followUpsNeeded:0,meetingsBooked:8,stages:{Contacted:20,'Meeting booked':8}};
  assert.deepEqual(pipelineSummary(summary),{...summary,meetingsBooked:null,stages:{Contacted:20,'Meeting booked':null}});
  assert.equal(summary.meetingsBooked,8);
});
test('pipeline filters preserve exact persisted evidence and never query booked meetings',()=>{
  for(const [filter,expected] of Object.entries({positive:['intent','positive'],booking:['bookingLinkSent',true],contacted:['stage','Contacted'],followup:['followUpDue',true],all:null,booked:null}))assert.deepEqual(pipelineFilter(filter),expected);
});

test('positive list excludes stopped prospects just like the workspace summary',()=>{
  const calls=[];
  const query={eq(...args){calls.push(['eq',...args]);return this;},neq(...args){calls.push(['neq',...args]);return this;}};
  assert.equal(applyPipelineFilter(query,'positive'),query);
  assert.deepEqual(calls,[['eq','intent','positive'],['neq','stage','Not interested']]);
  calls.length=0;
  applyPipelineFilter(query,'booking');
  assert.deepEqual(calls,[['eq','bookingLinkSent',true]]);
});
