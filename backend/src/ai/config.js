import {z} from 'zod';

const flag = z.enum(['true','false']).transform(value=>value==='true');
const integer = max => z.coerce.number().int().positive().max(max);
const endpoint = z.string().url().refine(value=>{
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return ['http:','https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
});

export function aiConfig(env=process.env) {
  const development = ['development','test'].includes(env.NODE_ENV ?? 'development');
  const enabled = flag.safeParse(env.AI ?? 'false');
  const fallback = flag.safeParse(env.AI_FALLBACK_TO_MOCK ?? 'false');
  const options = z.object({
    base: endpoint, model:z.string().trim().min(1).max(100), timeout:integer(300000),
    context:integer(131072), output:integer(8192), temperature:z.coerce.number().min(0).max(2),
    keepAlive:z.string().regex(/^\d+(ms|s|m|h)$/)
  }).safeParse({
    base:env.OLLAMA_BASE_URL ?? (development?'http://127.0.0.1:11400':''),
    model:env.OLLAMA_MODEL ?? 'qwen3:4b', timeout:env.AI_TIMEOUT_MS ?? 60000,
    context:env.OLLAMA_CONTEXT_LENGTH ?? 2048, output:env.OLLAMA_MAX_OUTPUT_TOKENS ?? 512,
    temperature:env.OLLAMA_TEMPERATURE ?? 0.2, keepAlive:env.OLLAMA_KEEP_ALIVE ?? '5m'
  });
  const provider = env.AI_PROVIDER ?? 'ollama';
  const tracing = flag.safeParse(env.LANGFUSE_ENABLED ?? 'false');
  const trace = z.object({base:endpoint,publicKey:z.string().trim().min(1),secret:z.string().trim().min(1),timeout:integer(10000)})
    .safeParse({base:env.LANGFUSE_BASE_URL ?? 'http://localhost:3000', publicKey:env.LANGFUSE_PUBLIC_KEY,
      secret:env.LANGFUSE_SECRET_KEY, timeout:env.LANGFUSE_TIMEOUT_MS ?? 3000});
  const invalid = !enabled.success || (enabled.data && development && (!options.success || provider!=='ollama' ||
    options.data.output>=options.data.context || !fallback.success));
  const mode = invalid ? 'invalid' : !development ? 'disabled' : enabled.data ? 'real' : 'mock';
  const status = !tracing.success ? 'degraded' : !tracing.data ? 'disabled' : trace.success ? 'configured' : 'degraded';
  return {
    mode, fallback:mode==='real' && fallback.data,
    options:mode==='real' ? options.data : undefined,
    observability:{enabled:tracing.data===true,status},
    trace:status==='configured' ? trace.data : undefined
  };
}
