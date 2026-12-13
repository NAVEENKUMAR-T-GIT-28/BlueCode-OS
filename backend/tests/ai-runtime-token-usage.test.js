import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTokenUsage as normalize, normalizeUsage} from '../src/ai/runtime/provider.js';

test('measured totals include the cached subset exactly once',()=>{
  assert.deepEqual(normalize({inputTokens:10,outputTokens:2,cachedInputTokens:7}),
    {kind:'measured',inputTokens:10,outputTokens:2,cachedInputTokens:7,totalTokens:12});
  assert.equal(normalize({inputTokens:0,outputTokens:0}).totalTokens,0);
});
test('unknown, partial and estimated counts retain their meaning',()=>{
  assert.deepEqual(normalize(),{kind:'unknown',inputTokens:null,outputTokens:null,totalTokens:null,cachedInputTokens:null});
  assert.equal(normalize({inputTokens:3}).totalTokens,null);
  assert.equal(normalize({outputTokens:2,totalTokens:4}).inputTokens,null);
  assert.equal(normalize({kind:'estimated',totalTokens:4}).kind,'estimated');
});
test('invalid counts and overflowing sums fail closed',()=>{
  for (const key of ['inputTokens','outputTokens','totalTokens','cachedInputTokens'])
    for (const value of [-1,0.1,Infinity,NaN,'0',true,Number.MAX_SAFE_INTEGER+1])
      assert.throws(()=>normalize({inputTokens:5,[key]:value}),RangeError);
  assert.throws(()=>normalize({inputTokens:Number.MAX_SAFE_INTEGER,outputTokens:1}),RangeError);
});
test('reject contradictory totals, cache and provenance',()=>{
  for (const row of [{inputTokens:1,outputTokens:2,totalTokens:4},{inputTokens:5,totalTokens:3},
    {cachedInputTokens:1},{inputTokens:3,cachedInputTokens:4},{kind:'unknown',inputTokens:0},
    {kind:'measured'},{kind:'invalid',totalTokens:1}]) assert.throws(()=>normalize(row));
});
test('Ollama receipt and existing engine output retain their exact shapes',()=>{
  const receipt={inputTokens:3,outputTokens:4,totalTokens:7,latencyMs:1.5};
  assert.deepEqual(normalizeUsage(receipt,'ollama'),{...receipt,costInr:0});
  assert.equal(normalize(receipt).cachedInputTokens,null);
  assert.equal(normalizeUsage(receipt,'other').costInr,null);
});
