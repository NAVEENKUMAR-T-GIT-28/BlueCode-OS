import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateTokenCost as cost} from '../src/ai/runtime/pricing.js';

const rates={version:'fixture-1',currency:'AAA',targetCurrency:'BBB',fxRate:'1.25',
  inputPerMillion:'2',cachedInputPerMillion:'0.50',outputPerMillion:'5'};
const usage={inputTokens:10,cachedInputTokens:6,outputTokens:2};

test('uncached + cached subset + output, exact FX without rounding',()=>{
  const result=cost(usage,rates);
  assert.equal(result.sourceAmount,'0.000021');
  assert.equal(result.amount,'0.00002625');
  assert.equal(result.version,rates.version);
  assert.equal(result.usageKind,'measured');
});
test('cache extremes and estimated provenance',()=>{
  assert.equal(cost({...usage,cachedInputTokens:0},rates).sourceAmount,'0.00003');
  const all=cost({...usage,cachedInputTokens:10,kind:'estimated'},rates);
  assert.equal(all.sourceAmount,'0.000015');
  assert.equal(all.usageKind,'estimated');
});
test('exact arithmetic beyond floating point precision',()=>{
  const result=cost({inputTokens:Number.MAX_SAFE_INTEGER,cachedInputTokens:0,outputTokens:0},
    {...rates,inputPerMillion:'0.0000000001',fxRate:'0.1'});
  assert.equal(result.sourceAmount,'0.9007199254740991');
  assert.equal(result.amount,'0.09007199254740991');
});
test('missing inputs never silently become free usage',()=>{
  for(const result of [cost({},rates),cost({totalTokens:12},rates),cost(usage,null),
    cost(usage,{...rates,fxRate:null}),cost(usage,{...rates,cachedInputPerMillion:null}),
    cost({...usage,cachedInputTokens:null},rates),cost(usage,{...rates,outputPerMillion:null})]){
    assert.equal(result.status,'unknown');
    assert.equal(result.amount,null);
  }
});
test('no cache split needed for equal rates, explicit zero remains zero',()=>{
  const shared={...rates,cachedInputPerMillion:'2.0',targetCurrency:'AAA',fxRate:'1.00'};
  assert.equal(cost({inputTokens:10,outputTokens:2},shared).amount,'0.00003');
  assert.equal(cost({inputTokens:0,outputTokens:0},rates).amount,'0');
  assert.equal(cost(usage,{...rates,inputPerMillion:'0',cachedInputPerMillion:'0',outputPerMillion:'0'}).amount,'0');
});
test('malformed decimals, identity, FX and inconsistent usage rejected',()=>{
  for(const delta of [{version:''},{currency:'aa'},{fxRate:'0'},{fxRate:1.1},{fxRate:'1e2'},
    {targetCurrency:'AAA'},{inputPerMillion:'-1'},{outputPerMillion:'NaN'},{cachedInputPerMillion:'1.2.3'}])
    assert.throws(()=>cost(usage,{...rates,...delta}));
  assert.throws(()=>cost({...usage,cachedInputTokens:11},rates));
  assert.throws(()=>cost({...usage,inputTokens:Number.MAX_SAFE_INTEGER},rates));
});
