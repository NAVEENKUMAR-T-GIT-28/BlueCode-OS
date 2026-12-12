import { runtimeConfig } from './config.js';
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
export function createOllama({config = runtimeConfig(), fetcher = fetch} = {}) {
  let busy = false;
  return Object.freeze({model:config.model,async generate({prompt, schema}) {
    if (busy) throw new Error('AI_BUSY');
    if (typeof prompt !== 'string' || !prompt.trim() || !schema || typeof schema !== 'object') throw new Error('AI_INVALID_INPUT');
    busy = true;
    try {
      const response = await fetcher(new URL('/api/generate',config.base), {method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(config.timeout),body:JSON.stringify({model:config.model,prompt,format:schema,stream:false,think:false,keep_alive:config.keepAlive,options:{num_ctx:config.context,num_predict:config.output,temperature:config.temperature}})});
      let r;
      try { r = await response.json(); }
      catch (error) {
        if (!response.ok) throw new Error('AI_PROVIDER_ERROR');
        throw error;
      }
      if (!r || typeof r !== 'object') throw new Error('AI_PROVIDER_ERROR');
      const inputTokens = count(r.prompt_eval_count), outputTokens = count(r.eval_count);
      const usage = {inputTokens,outputTokens,totalTokens:inputTokens === null || outputTokens === null ? null : count(inputTokens+outputTokens),costInr:0,latencyMs:count(r.total_duration) === null ? null : r.total_duration/1e6};
      // Even a failed HTTP request can report usage. Never accept its output.
      if (!response.ok) throw Object.assign(new Error('AI_PROVIDER_ERROR'),{usage});
      try {
        if (r.done !== true || r.done_reason !== 'stop' || r.thinking?.trim()) throw new Error();
        const content = JSON.parse(r.response);
        if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error();
        return {provider:'ollama',model:config.model,content,usage};
      } catch { throw Object.assign(new Error('AI_INVALID_RESPONSE'),{usage}); }
    } finally { busy = false; }
  }});
}
