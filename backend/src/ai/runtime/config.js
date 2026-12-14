// Isolated BC03 runtime. No legacy mock or fallback configuration.
export function runtimeConfig(env = process.env) {
  const fail = () => { throw new Error('AI_CONFIGURATION_ERROR'); };
  const integer = (key, fallback, min, max) => {
    const raw = env[key] ?? String(fallback);
    if (!/^\d+$/.test(raw)) fail();
    const n = Number(raw); if (!Number.isSafeInteger(n) || n < min || n > max) fail(); return n;
  };
  if (!['development','test'].includes(env.NODE_ENV ?? 'development')) fail();
  if ((env.AI_PROVIDER ?? 'ollama') !== 'ollama' || (env.OLLAMA_THINK ?? 'false') !== 'false') fail();
  let base;
  try { base = new URL(env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434'); }
  catch { fail(); }
  if (base.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(base.hostname) || base.username || base.password || base.pathname !== '/' || base.search || base.hash) fail();
  const model = env.OLLAMA_MODEL ?? 'qwen3:4b';
  if (!/^[a-zA-Z0-9_.:-]{1,100}$/.test(model)) fail();
  const context = integer('OLLAMA_NUM_CTX',4096,512,32768);
  const output = integer('OLLAMA_MAX_OUTPUT_TOKENS',512,1,8192);
  const temperature = Number(env.OLLAMA_TEMPERATURE ?? '0');
  const keepAlive = env.OLLAMA_KEEP_ALIVE ?? '5m';
  if (output >= context || !Number.isFinite(temperature) || temperature < 0 || temperature > 2 || !/^\d+[smh]$/.test(keepAlive)) fail();
  // RC1's local CUDA runner crashes during warm-up. Select CPU before dispatch, never retry a generation.
  const cpuOnly=env.BC_HOSTED_RC==='1';
  return Object.freeze({base:base.origin,model,context,output,temperature,keepAlive,think:false,cpuOnly,concurrency:integer('AI_MAX_CONCURRENCY',1,1,1),timeout:integer('AI_TIMEOUT_MS',cpuOnly?180000:60000,1000,300000)});
}

// Only explicit in-process test transports may exercise the paid contract.
export function chatConfig(env){
  const {OPENAI_MODEL:model,AI_PRICE_VERSION:priceVersion}=env;
  const input=Number(env.OPENAI_CONTEXT_BOUND), output=Number(env.OPENAI_MAX_COMPLETION_TOKENS);
  const temperature=Number(env.OPENAI_TEMPERATURE), timeout=Number(env.AI_TIMEOUT_MS??60000);
  if(env.NODE_ENV!=='test'||env.AI_PROVIDER!=='openai'||!model||!/^[A-Za-z0-9_.:-]{1,100}$/.test(model)||
    !priceVersion?.trim()||![input,output,timeout].every(n=>Number.isSafeInteger(n)&&n>0)||
    !Number.isSafeInteger(input+output)||output>=input||!env.OPENAI_TEMPERATURE?.trim()||!Number.isFinite(temperature)||temperature<0||temperature>2)
    throw Error('AI_CONFIGURATION_ERROR');
  return Object.freeze({model,priceVersion,input,output,temperature,timeout,fixtureOnly:true});
}
