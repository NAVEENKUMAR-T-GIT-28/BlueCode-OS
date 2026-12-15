import test from 'node:test';
import assert from 'node:assert/strict';
import {followupPage,automationStatus,activeStage} from '../src/features/follow-ups/read-state.mjs';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
const row={id:'a',outreach_id:'b',stage:1,status:'due',original:{recipient:'a@example.test'},outreach:{prospects:{}}};
test('follow-up pages preserve zero and reject malformed or duplicate rows',()=>{assert.equal(followupPage({followUps:[],total:0}).total,0);assert.equal(followupPage({followUps:[],total:null}),null);assert.equal(followupPage({followUps:[row,row],total:2}),null);assert.equal(followupPage({followUps:[row],total:1}).rows[0],row);assert.equal(automationStatus({enabled:false,delays:[1,2],first:0}).first,0);assert.equal(automationStatus({enabled:'false',delays:[1,2]}),null);});
test('sequence suppression preserves recorded reply and terminal status; writes locked',()=>{assert.equal(activeStage(row,1),true);for(const status of ['replied','cancelled','completed_no_reply'])assert.equal(activeStage({...row,status},1),false);assert.equal(activeStage({...row,outreach:{...row.outreach,status:'replied'}},1),false);assert.equal(activeStage({...row,first_sent_at:'recorded'},1),false);assert.throws(()=>assertEndpoint('/follow-ups/00000000-0000-4000-8000-000000000001','PATCH'));});
