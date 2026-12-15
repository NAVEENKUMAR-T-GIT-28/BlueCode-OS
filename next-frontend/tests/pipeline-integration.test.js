import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {livePipelineRow,pipelinePage,pipelineFilter} from '../src/features/analytics/pipelineView.js';
const id='12345678-1234-1234-1234-123456789abc';
test('pipeline review is prospect scoped and stopped or contradictory records cannot initiate outreach',()=>{
 const row={id,stage:'Ready to contact'};
 assert.equal(livePipelineRow(row).nextAction.to,`/outreach?prospectId=${id}&review=1`);
 for(const extra of [{intent:'negative'},{status:'do not contact'},{meetingBooked:true},{intent:'neutral'},{bookingLinkSent:true},{id:'bad'}])assert.equal(livePipelineRow({...row,...extra}).nextAction.to,null);
 assert.equal(livePipelineRow({id,stage:'Contacted',intent:'neutral',followUpDue:true}).nextAction.to,`/outreach?prospectId=${id}&review=1`);
});
test('pipeline page rejects malformed identity and duplicate rows; booked filter unavailable',()=>{
 assert.equal(pipelinePage({data:[],pagination:{total:0}}),true);
 for(const data of [[null],[{id:'bad'}],[{id},{id}]])assert.equal(pipelinePage({data,pagination:{total:2}}),false);
 assert.equal(pipelinePage({data:[{id}],pagination:{total:0}}),false);
 assert.equal(pipelineFilter('booked'),'all');
 const ui=readFileSync('src/features/analytics/Pipeline.jsx','utf8');assert.match(ui,/href=\{action.to\}/);assert.match(ui,/value="booked" disabled/);
});
