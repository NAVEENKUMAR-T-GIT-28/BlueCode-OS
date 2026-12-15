import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {discoveryReadState} from '../src/features/discovery/read-state.mjs';
import {resultPath} from '../src/features/discovery/discoveryProfiles.mjs';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
test('authenticated discovery reads load and retry independently of provider flag',async()=>{let calls=0;const q={enabled:true,isPending:true,data:{total:0},refetch:async()=>{calls++;throw Error('offline');}};const s=discoveryReadState(q,'/prospects');assert.equal(s.loading,true);assert.equal(s.data.total,0);await s.retry();assert.equal(calls,1);const blocked=discoveryReadState({...q,enabled:false},'/prospects');await blocked.retry();assert.equal(blocked.data,undefined);assert.equal(calls,1);assert.equal(discoveryReadState({isPending:true},'/leads',true).loading,true);});
test('saved result routes allowed but provider writes remain locked',()=>{const id='12345678-1234-1234-1234-123456789abc';for(const view of ['prospects','leads','decision-makers','history'])assert.doesNotThrow(()=>assertEndpoint(resultPath({view,id,companyId:id,icpId:id})));for(const [path,method] of [['/prospects/discover','POST'],['/prospects/'+id+'/re-evaluate','POST']])assert.throws(()=>assertEndpoint(path,method));const s=readFileSync(new URL('../src/features/discovery/Discovery.jsx',import.meta.url),'utf8');assert.match(s,/if\(!liveApiEnabled\|\|!running\(job\)\)return/);assert.match(s,/disabled=\{!liveApiEnabled\} onClick=\{cancel\}/);});
