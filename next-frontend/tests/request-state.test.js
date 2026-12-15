import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('request retry is explicit, guarded and handles rejected reads',()=>{
 const s=read('src/features/dashboard/RequestState.jsx');
 for(const pattern of [/busy.current\|\|/,/await request.refetch\(\)/,/catch\{setFailed\(true\)/,/finally\{busy.current=false/,/disabled=\{retrying/,/result\?\.error/])assert.match(s,pattern);
 assert.doesNotMatch(s,/request.error.message|useEffect|apiRequest/);
});
test('non-dashboard requests use compact results recovery',()=>{
 for(const p of ['analytics/FounderList.jsx','analytics/Reports.jsx','dashboard/NextBestAction.jsx'])assert.match(read('src/features/'+p),/scope="results"/);
 assert.match(read('src/features/dashboard/RequestState.jsx'),/LoadingState variant="compact"/);
});
