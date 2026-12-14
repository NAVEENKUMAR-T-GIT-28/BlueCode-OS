import { runtimeConfig } from './config.js';
import {normalizeUsage} from './provider.js';
const name = 'ollama';
export function createOllama({config = runtimeConfig(), fetcher = fetch} = {}) {
  config=Object.freeze({...config});
  const generation=Object.freeze({api:'ollama.generate.v1',context:config.context,output:config.output,
    temperature:config.temperature,think:config.think});
  let busy = false;
  return Object.freeze({name,model:config.model,generation,async generate({prompt, schema}) {
    if (busy) throw new Error('AI_BUSY');
    if (typeof prompt !== 'string' || !prompt.trim() || !schema || typeof schema !== 'object') throw new Error('AI_INVALID_INPUT');
    busy = true;
    try {
      const options={num_ctx:config.context,num_predict:config.output,temperature:config.temperature};
      if(config.cpuOnly) options.num_gpu=0;
      const response = await fetcher(new URL('/api/generate',config.base), {method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(config.timeout),body:JSON.stringify({model:config.model,prompt,format:schema,stream:false,think:false,keep_alive:config.keepAlive,options})});
      let r;
      try { r = await response.json(); }
      catch (error) {
        if (!response.ok) throw new Error('AI_PROVIDER_ERROR');
        throw error;
      }
      if (!r || typeof r !== 'object') throw new Error('AI_PROVIDER_ERROR');
      const usage = normalizeUsage({
        inputTokens:r.prompt_eval_count, outputTokens:r.eval_count,
        latencyMs:Number.isSafeInteger(r.total_duration) ? r.total_duration/1e6 : null
      }, name);
      // Even a failed HTTP request can report usage. Never accept its output.
      if (!response.ok) throw Object.assign(new Error('AI_PROVIDER_ERROR'),{usage});
      try {
        if (r.model !== undefined && r.model !== config.model) throw new Error();
        if (r.done !== true || r.done_reason !== 'stop' || r.thinking?.trim()) throw new Error();
        const content = JSON.parse(r.response);
        if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error();
        return {provider:name,model:config.model,content,usage};
      } catch { throw Object.assign(new Error('AI_INVALID_RESPONSE'),{usage}); }
    } finally { busy = false; }
  }});
}
