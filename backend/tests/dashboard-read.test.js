import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardDiscoveryOptions,dashboardPriority} from '../src/modules/founder/dashboard.js';

test('dashboard requests Hot leads before the RPC limit without enabling production provisional mode',()=>{
  assert.deepEqual(dashboardDiscoveryOptions('production'),{development:false,view:'leads',priority:'Hot',sort:'exactFit',page:1,limit:3});
  assert.equal(dashboardDiscoveryOptions('test').development,true);
});
test('dashboard displays exact fit rather than final qualification score and only the selected primary contact',()=>{
  const row={id:'b',company:'B',current_revision:true,exact_fit_score:95,final_score:80,contacts:[{name:'Other'},{name:'Primary',position:'CEO',primary:true}]};
  assert.deepEqual(dashboardPriority([row,{...row,id:'a',contacts:[]},{...row,id:'c',exact_fit_score:89},{...row,id:'d',current_revision:false}]),[
    {id:'a',company:'B',score:95,person:undefined,role:undefined},
    {id:'b',company:'B',score:95,person:'Primary',role:'CEO'}]);
});
