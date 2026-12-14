import test from 'node:test';
import assert from 'node:assert/strict';
import {runtimeConfig} from '../src/ai/runtime/config.js';
import {createOllama} from '../src/ai/runtime/ollama.js';
const config = runtimeConfig({});
const input = {prompt:'Return ready',schema:{type:'object'}};
const receipt = {done:true,done_reason:'stop',response:'{"status":"ready"}',prompt_eval_count:18,eval_count:10,total_duration:1000000};
const response = r => ({ok:true,json:async()=>r});
test('HostedRC selects CPU before dispatch and never retries a failed model load',async()=>{
  for(const hosted of ['0','1']){
    const cfg=runtimeConfig({NODE_ENV:'development',BC_HOSTED_RC:hosted});
    assert.equal(cfg.timeout,hosted==='1'?180000:60000);
    let calls=0;
    const provider=createOllama({config:cfg,fetcher:async(_,opts)=>{
      calls++;
      assert.equal(JSON.parse(opts.body).options.num_gpu,hosted==='1'?0:undefined);
      return {ok:false,json:async()=>({error:'Load failed'})};
    }});
    await assert.rejects(provider.generate(input),/AI_PROVIDER_ERROR/);
    assert.equal(calls,1);
  }
});
test('defaults and fail closed configuration',()=>{assert.equal(config.context,4096);assert.equal(config.think,false);for(const env of [{NODE_ENV:'production'},{AI_PROVIDER:'mock'},{OLLAMA_THINK:'true'},{AI_MAX_CONCURRENCY:'2'},{OLLAMA_BASE_URL:'http://example.com'}])assert.throws(()=>runtimeConfig(env));});
test('real request contract and receipt',async()=>{const p=createOllama({config,fetcher:async(url,opts)=>{assert.equal(url.pathname,'/api/generate');const b=JSON.parse(opts.body);assert.equal(b.think,false);assert.equal(b.options.num_predict,512);assert.deepEqual(b.format,input.schema);return response(receipt);}});const r=await p.generate(input);assert.equal(r.usage.totalTokens,28);assert.equal(r.usage.costInr,0);assert.equal(r.content.status,'ready');});
test('invalid output preserves usage',async()=>{const p=createOllama({config,fetcher:async()=>response({...receipt,response:'invalid'})});await assert.rejects(p.generate(input),e=>e.message==='AI_INVALID_RESPONSE'&&e.usage.totalTokens===28);});
test('single instance concurrency and release',async()=>{let release;const p=createOllama({config,fetcher:()=>new Promise(r=>{release=r;})});const first=p.generate(input);await assert.rejects(p.generate(input),/AI_BUSY/);release(response(receipt));await first;const next=p.generate(input);release(response(receipt));await next;});
test('unknown usage is not zero',async()=>{const p=createOllama({config,fetcher:async()=>response({...receipt,eval_count:undefined})});assert.equal((await p.generate(input)).usage.totalTokens,null);});
