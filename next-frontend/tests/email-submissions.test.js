import test from 'node:test';
import assert from 'node:assert/strict';
import {allowanceView} from '../src/features/dashboard/emailAllowance.js';
import {readFileSync} from 'node:fs';
test('allowance uses explicit category and never sums totals',()=>{
  const rows=[{category:'initial',remaining:200,limit:200},{category:'emails',remaining:300,limit:600}];
  assert.deepEqual(allowanceView(rows,'emails'),{remaining:300,limit:600,percent:50});
  assert.equal(allowanceView(rows.slice(0,1),'emails').remaining,null);
});
test('allowance preserves zero and suppresses unknown or invalid progress',()=>{
  for(const [remaining,limit,percent] of [[0,200,0],[200,200,100],[null,200,null],[0,0,null],[201,200,null],[-1,200,null],['0',200,null]]) {
    assert.equal(allowanceView([{category:'first',remaining,limit}],'first').percent,percent);
  }
  assert.equal(allowanceView([null,{category:'first',remaining:0,limit:200},{category:'first',remaining:0,limit:200}],'first').percent,null);
});
test('submission component retains destination and acceptance caveat',()=>{
  const source=readFileSync(new URL('../src/features/dashboard/EmailSubmissions.jsx',import.meta.url),'utf8');
  assert.match(source,/href="\/outreach"/); assert.match(source,/Accepted by Gmail/); assert.match(source,/does not confirm inbox delivery/); assert.match(source,/display\(messages\?\.\[key\]\)/);
});
