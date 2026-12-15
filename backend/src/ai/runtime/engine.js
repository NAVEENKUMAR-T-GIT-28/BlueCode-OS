import {isDeepStrictEqual} from 'node:util';
import {createHash,randomBytes} from 'node:crypto';
import {createOllama} from './ollama.js';
import {normalizeUsage} from './provider.js';
import {createObservability} from './observability.js';
import {getWorkflow} from './workflows.js';
// Shared within one Node process, including separately constructed engines.
let busy = false;
const diagnostics = new Set(['MODEL_MISMATCH','INCOMPLETE_GENERATION','UNEXPECTED_THINKING','INVALID_JSON','INVALID_SCHEMA','CTA_MISMATCH','INVALID_EVIDENCE','UNAUTHORIZED_URL','FOLLOWUP_CONSTRAINT','STORAGE_CONSTRAINT','PROVIDER_MISMATCH']);
const safeCodes = new Set(['AI_BUSY','AI_INVALID_RESPONSE','AI_PROVIDER_ERROR','AI_INVALID_INPUT']);
// Match octet_length(result::text) for PostgreSQL JSONB, including spaces
// after separators, escaped text and the expanded decimal form of numbers.
function storageCompatible(output) {
  let remaining=262144;
  function spend(bytes) { remaining-=bytes; return remaining>=0; }
  function stringFits(value) {
    return value.length<=remaining && !value.includes('\0') && value.isWellFormed() &&
      spend(Buffer.byteLength(JSON.stringify(value)));
  }
  function fits(value) {
    if (typeof value==='string') return stringFits(value);
    if (value===null || typeof value==='boolean') return spend(String(value).length);
    if (typeof value==='number' && Number.isFinite(value)) {
      const [digits,exp]=Math.abs(value).toString().split('e');
      if (!exp) return spend(String(value).length);
      const length=Number(exp)>0 ? Number(exp)+1 : 1-Number(exp)+digits.replace('.','').length;
      return spend(length+Number(value<0));
    }
    if (typeof value!=='object' || !spend(2)) return false;
    const array=Array.isArray(value);
    if (!array && Object.getPrototypeOf(value)!==Object.prototype) return false;
    const keys=Object.keys(value);
    if (array && keys.length!==value.length) return false;
    if (!spend(2*Math.max(0,keys.length-1))) return false;
    for (const key of keys) {
      if (!array && (!stringFits(key) || !spend(2))) return false;
      if (!fits(value[key])) return false;
    }
    return true;
  }
  try {
    return !!output && typeof output==='object' && !Array.isArray(output) && Object.keys(output).length>0 && fits(output);
  } catch { return false; }
}
import {chatConfig,runtimeConfig} from './config.js';
import {createOpenAI} from './openai.js';

export function configuredProvider({env=process.env,fetcher,mock}={}){
  if(env.AI_PROVIDER==='mock'&&env.NODE_ENV==='test'&&mock?.name==='mock'&&typeof mock.generate==='function')return mock;
  if(env.AI_PROVIDER==='openai')return createOpenAI({config:chatConfig(env),fetcher,key:env.OPENAI_API_KEY});
  return createOllama({config:runtimeConfig(env),fetcher});
}

function prepare(workflow, input, provider) {
  try {
    if (workflow.validateInput(input)) {
      const prompt = workflow.prompt(input);
      if (typeof prompt === 'string' && prompt.trim() && workflow.schema && typeof workflow.schema === 'object') {
        const schema = structuredClone(workflow.schema);
        const requestHash = createHash('sha256').update(JSON.stringify([
          'bc03-v2',provider?.name,provider?.model,workflow.version,schema,input,prompt,provider?.generation??{}
        ])).digest('hex');
        return {prompt,schema,requestHash};
      }
    }
  } catch { /* A malformed context must not escape into an error response. */ }
  throw new Error('AI_INVALID_INPUT');
}
// Used to bind an entire selection before its first engine invocation.
export function workflowRequestHash(workflow,input,provider) {
  return prepare(workflow,input,provider).requestHash;
}
export function createEngine({provider = configuredProvider(), observability = createObservability(), accounting, resolveWorkflow = getWorkflow} = {}) {
  return Object.freeze({async execute({workflowId,input,user,operationKey,application} = {}) {
    const workflow = resolveWorkflow(workflowId);
    const billable = workflowId !== 'system.readiness';
    if (typeof provider?.generate !== 'function') throw new Error('AI_CONFIGURATION_ERROR');
    if (billable && (!accounting || !user?.id || !user?.startupId || typeof operationKey !== 'string' || !operationKey.trim() || operationKey.length > 200 || !provider.model)) throw new Error('AI_ACCOUNTING_REQUIRED');
    if (provider.name==='openai' && (!billable || !provider.generation?.priceVersion || !application))
      throw new Error('AI_CONFIGURATION_ERROR');
    if (application!==undefined && (!billable || !['ollama','openai'].includes(provider.name) ||
        typeof accounting.prepareApplication!=='function' || typeof accounting.readApplication!=='function'))
      throw new Error('AI_CONFIGURATION_ERROR');
    const {prompt,schema,requestHash} = prepare(workflow,input,provider);
    if (busy) throw new Error('AI_BUSY');
    const traceId = randomBytes(16).toString('hex');
    const {name, model} = provider;
    busy = true;
    const startedAt = new Date().toISOString();
    let outcome, failure, claim, diagnostic, dispatched = false;
    const identity={operationKey,workflowId,promptVersion:workflow.version,model,requestHash};
    let applicationId;
    async function recover(executionId, state) {
      const recovered=applicationId
        ? (await accounting.readApplication(user,{operationKey,applicationId,executionId})).execution
        : await accounting.retrieve(user,{...identity,executionId});
      if (!recovered) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
      if (recovered.status !== 'completed') return null;
      if (recovered.executionId!==executionId || !['claimed','dispatching','uncertain','confirmed'].includes(state) ||
          !workflow.validateOutput(recovered.result) || !storageCompatible(recovered.result)) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
      return {workflowId,promptVersion:workflow.version,provider:name,model,
        ...(applicationId?{executionId}:{}),output:structuredClone(recovered.result),usage:normalizeUsage(recovered.receipt,name),
        traceId:recovered.traceId,observability:'recovered'};
    }
    try {
      if (billable) {
        if (application!==undefined) {
          applicationId=await accounting.prepareApplication(user,identity,application);
          if (!applicationId) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
        }
        try { claim = await accounting.reserve(user,{...identity,provider:name,traceId,...(name==='openai'?{generation:provider.generation}:{})}); }
        catch (error) {
          if (error?.message !== 'AI_DUPLICATE_OPERATION' || !error.executionId) throw error;
          const recovered=await recover(error.executionId,error.executionState);
          if (recovered) return recovered;
          throw error;
        }
        if (applicationId) {
          const binding=await accounting.readApplication(user,{operationKey,applicationId});
          if (binding.state!=='bound' || binding.executionId!==claim.executionId) throw new Error('AI_ACCOUNTING_UNAVAILABLE');
        }
        // Do not infer on a missing, rejected or lost dispatch acknowledgement.
        await accounting.dispatch(user,{operationKey,token:claim.token});
      }
      dispatched = true;
      const result = await provider.generate({prompt,schema,traceId});
      const invalid=reason=>{throw Object.assign(new Error('AI_INVALID_RESPONSE'),{usage:result?.usage,diagnostic:reason});};
      if(name && result?.provider !== name) invalid('PROVIDER_MISMATCH');
      if(model && result?.model !== model) invalid('MODEL_MISMATCH');
      if(!workflow.validateOutput(result?.content)) invalid(workflow.outputDiagnostic?.(result?.content)??'INVALID_SCHEMA');
      if(!storageCompatible(result.content)) invalid('STORAGE_CONSTRAINT');
      outcome = {workflowId,promptVersion:workflow.version,provider:result.provider,model:result.model,
        ...(applicationId?{executionId:claim.executionId}:{}),output:structuredClone(result.content),usage:normalizeUsage(result.usage,name),traceId};
      if (billable) await accounting.complete(user,{operationKey,token:claim.token,usage:outcome.usage,output:outcome.output});
      return outcome;
    } catch (error) {
      if (!dispatched) throw error;
      if (outcome && claim) {
        try {
          const recovered=await recover(claim.executionId,'dispatching');
          if (recovered && recovered.traceId===outcome.traceId && isDeepStrictEqual(recovered.output,outcome.output) && isDeepStrictEqual(recovered.usage,outcome.usage)) { outcome=undefined; dispatched=false; return recovered; }
        } catch { /* No repeat inference or settlement on ambiguous completion. */ }
      }
      if (outcome) { failure = Object.assign(new Error('AI_SETTLEMENT_UNCERTAIN'),{usage:outcome.usage,operationKey}); outcome = undefined; throw failure; }
      const code = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'AI_TIMEOUT' : safeCodes.has(error?.message) ? error.message : 'AI_PROVIDER_ERROR';
      if(code==='AI_INVALID_RESPONSE' && diagnostics.has(error?.diagnostic)) diagnostic=error.diagnostic;
      failure = Object.assign(new Error(code),{usage:normalizeUsage(error?.usage,name)});
      if (claim) {
        try { await accounting.settle(user,{operationKey,token:claim.token,state:code === 'AI_INVALID_RESPONSE' ? 'failed' : 'uncertain',usage:failure.usage}); }
        catch { failure = Object.assign(new Error('AI_SETTLEMENT_UNCERTAIN'),{usage:failure.usage,operationKey}); }
      }
      throw failure;
    } finally {
      busy = false;
      let status = 'failed';
      try {
        if (dispatched) status = await observability.record({
          traceId,workflowId,promptVersion:workflow.version,provider:name,model,
          usage:outcome?.usage??failure?.usage,code:failure?.message,diagnostic,startedAt,endedAt:new Date().toISOString()
        });
      } catch {}
      if(outcome) outcome.observability = status;
      if(failure) Object.assign(failure,{observability:status,traceId});
    }
  }});
}
