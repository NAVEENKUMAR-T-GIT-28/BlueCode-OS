import {createHash,randomBytes} from 'node:crypto';
import {createOllama} from './ollama.js';
import {normalizeUsage} from './provider.js';
import {createObservability} from './observability.js';
import {getWorkflow} from './workflows.js';
// Shared within one Node process, including separately constructed engines.
let busy = false;
const safeCodes = new Set(['AI_BUSY','AI_INVALID_RESPONSE','AI_PROVIDER_ERROR','AI_INVALID_INPUT']);
function prepare(workflow, input) {
  try {
    if (workflow.validateInput(input)) {
      const prompt = workflow.prompt(input);
      if (typeof prompt === 'string' && prompt.trim() && workflow.schema && typeof workflow.schema === 'object') {
        const requestHash = createHash('sha256').update(JSON.stringify([prompt,workflow.schema])).digest('hex');
        return {prompt,requestHash};
      }
    }
  } catch { /* A malformed context must not escape into an error response. */ }
  throw new Error('AI_INVALID_INPUT');
}
export function createEngine({provider = createOllama(), observability = createObservability(), accounting, resolveWorkflow = getWorkflow} = {}) {
  return Object.freeze({async execute({workflowId,input,user,operationKey} = {}) {
    const workflow = resolveWorkflow(workflowId);
    const billable = workflowId !== 'system.readiness';
    if (typeof provider?.generate !== 'function') throw new Error('AI_CONFIGURATION_ERROR');
    if (billable && (!accounting || !user?.id || !user?.startupId || typeof operationKey !== 'string' || !operationKey.trim() || operationKey.length > 200 || !provider.model)) throw new Error('AI_ACCOUNTING_REQUIRED');
    const {prompt,requestHash} = prepare(workflow,input);
    if (busy) throw new Error('AI_BUSY');
    const traceId = randomBytes(16).toString('hex');
    const {name, model} = provider;
    busy = true;
    const startedAt = new Date().toISOString();
    let outcome, failure, claim, dispatched = false;
    try {
      if (billable) {
        claim = await accounting.reserve(user,{operationKey,workflowId,promptVersion:workflow.version,model,provider:name,requestHash,traceId});
        // Do not infer on a missing, rejected or lost dispatch acknowledgement.
        await accounting.dispatch(user,{operationKey,token:claim.token});
      }
      dispatched = true;
      const result = await provider.generate({prompt,schema:workflow.schema,traceId});
      if ((name && result?.provider !== name) || (model && result?.model !== model) ||
          !workflow.validateOutput(result?.content)) throw Object.assign(new Error('AI_INVALID_RESPONSE'),{usage:result?.usage});
      outcome = {workflowId,promptVersion:workflow.version,provider:result.provider,model:result.model,
        output:structuredClone(result.content),usage:normalizeUsage(result.usage,name),traceId};
      if (billable) await accounting.settle(user,{operationKey,token:claim.token,state:'confirmed',usage:outcome.usage});
      return outcome;
    } catch (error) {
      if (!dispatched) throw error;
      if (outcome) { failure = Object.assign(new Error('AI_SETTLEMENT_UNCERTAIN'),{usage:outcome.usage,operationKey}); outcome = undefined; throw failure; }
      const code = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'AI_TIMEOUT' : safeCodes.has(error?.message) ? error.message : 'AI_PROVIDER_ERROR';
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
          usage:outcome?.usage??failure?.usage,code:failure?.message,startedAt,endedAt:new Date().toISOString()
        });
      } catch {}
      if(outcome) outcome.observability = status;
      if(failure) Object.assign(failure,{observability:status,traceId});
    }
  }});
}
