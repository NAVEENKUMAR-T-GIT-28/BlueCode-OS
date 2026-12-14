import test from 'node:test';
import assert from 'node:assert/strict';
import {reportWindow,reportAvailable,reportStats,reportValue} from '../src/pages/reportView.js';
const data={period:{from:'2026-01-01T00:00:00Z',to:'2026-01-16T00:00:00Z'},eligibility:{pilotReportReady:true,monthlyReportReady:false},summary:{total:0,booked:9,requested:4}};
test('export requires exact eligibility, summary and valid period',()=>{
 assert.equal(reportAvailable(data,'pilot'),true); assert.equal(reportAvailable(data,'monthly'),false);
 for(const bad of [null,{}, {...data,summary:null},{...data,period:{from:'bad',to:'bad'}},{...data,eligibility:{pilotReportReady:'true'}}]) assert.equal(reportAvailable(bad,'pilot'),false);
});
test('period uses UTC dates and rejects reversed bounds',()=>{
 assert.deepEqual(reportWindow(data),{from:'2026-01-01',to:'2026-01-16'});
 assert.equal(reportWindow({period:{from:data.period.to,to:data.period.from}}),null);
});
test('unsupported meetings and absent values never become zero',()=>{
 assert.deepEqual(reportStats(data.summary),{total:0,booked:null,requested:null});
 assert.equal(reportValue(0),0); for(const v of [null,undefined,NaN,-1,'0']) assert.equal(reportValue(v),'Unavailable');
});
