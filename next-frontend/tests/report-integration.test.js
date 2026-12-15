import test from 'node:test';
import assert from 'node:assert/strict';
import {reportAvailable,reportWindow,reportRate,reportValue,reportState} from '../src/features/analytics/reportView.js';
const data={eligibility:{pilotReportReady:true,monthlyReportReady:false},period:{from:'2026-01-01T12:00:00+00:00',to:'2026-01-16T12:00:00+00:00'},summary:{total:0}};
test('report rejects invalid dates, incomplete cycles and future periods',()=>{
 assert.equal(reportAvailable(data,'pilot',Date.parse('2026-01-17')),true);
 assert.equal(reportAvailable(data,'pilot',Date.parse('2026-01-15')),false);
 assert.equal(reportAvailable({...data,summary:[]},'pilot'),false);
 assert.equal(reportAvailable({...data,period:{...data.period,to:'2026-01-15'}},'pilot'),false);
 assert.equal(reportWindow({period:{from:'2026-02-30',to:'2026-03-20'}}),null);
});
test('report state distinguishes locked, malformed, passive and fetching; metrics fail closed',()=>{
 const request={enabled:true,data};
 assert.equal(reportState(request,'pilot'),'ready');
 assert.equal(reportState(request,'monthly'),'locked');
 assert.equal(reportState({...request,isFetching:true},'pilot'),'loading');
 assert.equal(reportState({...request,enabled:false},'pilot'),'passive');
 assert.equal(reportState({...request,data:{...data,summary:[]}},'pilot'),'invalid');
 assert.equal(reportValue(0),0);assert.equal(reportValue(1.5),'Unavailable');
 assert.equal(reportRate(0),'0%');assert.equal(reportRate(101),'Unavailable');
});
