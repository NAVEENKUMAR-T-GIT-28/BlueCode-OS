import test from 'node:test';
import assert from 'node:assert/strict';
import {livePipelineRow,livePipelineMetrics} from '../src/pages/pipelineView.js';
test('live stages never infer submission or meetings from legacy status',()=>{
  assert.equal(livePipelineRow({status:'queued for prospecting'}).pipelineStage,'Unavailable');
  assert.equal(livePipelineRow({stage:'Ready to contact',status:'meeting booked'}).pipelineStage,'Ready to contact');
  assert.equal(livePipelineRow({stage:'Meeting booked',meetingBooked:true}).pipelineStage,'Unavailable');
});
test('live next actions use persisted stage and exact intent without invented follow-up number',()=>{
  assert.equal(livePipelineRow({stage:'Contacted',followUpDue:true}).nextAction.label,'Review follow-up');
  assert.equal(livePipelineRow({stage:'Not interested',followUpDue:true}).nextAction.to,null);
  assert.equal(livePipelineRow({stage:'Contacted',intent:'positive-ish'}).intentLabel,'');
  assert.equal(livePipelineRow({stage:'Contacted',intent:'unknown',followUpDue:true}).nextAction.label,'Review reply');
  assert.equal(livePipelineRow({stage:'Interested',intent:'positive'}).nextAction.label,'Review positive reply');
});
test('workspace metrics preserve zero and never fall back to page counts or unverified meetings',()=>{
  assert.equal(livePipelineMetrics().positiveReplies,'Unavailable');
  const m=livePipelineMetrics({positiveReplies:0,meetingsBooked:0,stages:{Contacted:12}});
  assert.equal(m.positiveReplies,0);assert.equal(m.meetingsBooked,'Unavailable');assert.equal(m.stages.Contacted,12);
});
