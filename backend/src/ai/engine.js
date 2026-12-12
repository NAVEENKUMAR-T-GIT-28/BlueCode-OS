import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {aiConfig} from './config.js';
import {aiError} from './errors.js';
import {mockProvider,selectProvider,unknownUsage,zeroUsage} from './providers.js';
import {resolveWorkflow} from './workflows.js';
import {exportRun} from './observability.js';

const id=z.string().uuid().toLowerCase().refine(v=>v!=='00000000-0000-0000-0000-000000000000');
const principal=z.object({userId:id,startupId:id,subscriptionId:id});
const operation=z.string().trim().min(1).max(200).refine(v=>!v.includes('\0'));
const recoverable=new Set(['AI_PROVIDER_UNAVAILABLE','AI_MODEL_NOT_FOUND','AI_INVALID_RESPONSE']);

// Supabase RPC envelope. A missing acknowledgement is never permission to dispatch.
async function rpc(accounting,name,args) {
  try {
    const response=await accounting.rpc(name,args);
    if (response?.error!==null || !Object.hasOwn(response,'data')) throw Error();
    return response.data;
  } catch {
    throw aiError('AI_USAGE_RECORD_FAILED');
  }
}

function checkCancelled(signal) {
  if (signal?.aborted) throw aiError('AI_CANCELLED');
}

function validate(workflow,content) {
  const parsed=workflow.output.safeParse(content);
  if (!parsed.success) throw aiError('AI_INVALID_RESPONSE');
  return parsed.data;
}

// Dependencies are server-owned. authorize must verify the authenticated principal
// and its access to these exact workflow facts before any reservation or inference.
export function createEngine({authorize,accounting,config=aiConfig(),persist}={}) {
  async function execute({workflow:name,actor,input,operationKey,signal}={}) {
    const workflow=resolveWorkflow(name);
    const identity=principal.safeParse(actor);
    if (!identity.success || typeof authorize!=='function') throw aiError('AI_ACCESS_DENIED');
    const key=operation.safeParse(operationKey);
    const parsed=workflow.input.safeParse(input);
    if (!key.success || !parsed.success || (signal!=null && !(signal instanceof AbortSignal))) {
      throw aiError('AI_INVALID_INPUT');
    }
    const context=Object.freeze(parsed.data);
    const user=Object.freeze(identity.data);
    checkCancelled(signal);
    if (await authorize({actor:user,workflow:name,input:context})!==true) throw aiError('AI_ACCESS_DENIED');
    checkCancelled(signal);
    if (!['development','test'].includes(process.env.NODE_ENV ?? 'development')) throw aiError('AI_DISABLED');
    const provider=selectProvider(config);
    const real=config.mode==='real';
    const runId=randomUUID();
    const {subscriptionId}=user;
    const scope={sid:user.startupId,actor:user.userId,op_key:key.data};
    const metadata={runId,subscriptionId,workflow:name,promptVersion:workflow.version,
      provider:real?'ollama':'mock',model:real?config.options.model:null};
    // Reserve the full configured context, including generated output.
    const status=await rpc(accounting,'reserve_ai_run',{...scope,metadata,budget:real?config.options.context:0});
    if (status==='duplicate') throw aiError('AI_DUPLICATE_RUN');
    if (status==='limit') throw aiError('AI_USAGE_LIMIT_EXCEEDED');
    if (status==='denied') throw aiError('AI_ACCESS_DENIED');
    if (status!=='reserved') throw aiError('AI_USAGE_RECORD_FAILED');

    const start=performance.now();
    let usage={...zeroUsage},output,failure,fallback=false,attemptError;
    try {
      checkCancelled(signal);
      if (real) usage={...unknownUsage};
      try {
        const result=await provider.generate({workflow,context,signal,onUsage:value=>{usage=value;}});
        usage=result.usage;
        checkCancelled(signal);
        output=validate(workflow,result.content);
      } catch (error) {
        usage=error.usage ?? usage;
        checkCancelled(signal);
        if (!real || config.fallback!==true || !recoverable.has(error.code)) throw error;
        attemptError=error.code;
        const sample=await mockProvider.generate({workflow,context});
        checkCancelled(signal);
        output=validate(workflow,sample.content);
        fallback=true;
      }
      if (persist) await persist({output,runId,provider:fallback?'mock':metadata.provider,
        model:fallback?null:metadata.model});
    } catch (error) {
      failure=error.name==='HttpError'?error:aiError('AI_INTERNAL_ERROR');
    }
    const latencyMs=Math.round(performance.now()-start);
    const errorCode=failure?.code ?? attemptError;
    const ambiguous=real && usage.totalTokens===null &&
      ['AI_TIMEOUT','AI_CANCELLED','AI_PROVIDER_UNAVAILABLE','AI_INTERNAL_ERROR'].includes(errorCode);
    const outcome=ambiguous || failure?.code==='AI_DRAFT_SAVE_UNCERTAIN'?'uncertain':failure?'failed':'confirmed';
    const receipt={runId,subscriptionId,...usage,fallback,latencyMs,...(errorCode?{errorCode}:{})};
    const run={runId,workflow:name,provider:fallback?'mock':metadata.provider,
      model:fallback?null:metadata.model,usage,latencyMs,outcome,fallback};
    // A lost settlement response requires reconciliation with the same receipt.
    // Never route it through provider recovery or automatically replay inference.
    const consumed=real && !fallback && outcome==='confirmed'?1:0;
    try {
      const ack=await rpc(accounting,'finish_ai_run',{...scope,result_meta:receipt,
        final_state:outcome,consumed});
      if (ack!==null) throw aiError('AI_USAGE_RECORD_FAILED');
    } catch (error) {
      await exportRun(config.trace,user.userId,{...run,outcome:'uncertain'},metadata);
      throw Object.assign(error,{...run,outcome:'uncertain',receipt,
        settlement:{operationKey:key.data,receipt,outcome,consumed}});
    }
    await exportRun(config.trace,user.userId,run,metadata);
    if (failure) throw Object.assign(failure,run);
    return {...run,output};
  }
  return {execute};
}
