import {createOllama} from './ollama.js';
import {createObservability} from './observability.js';
import {getWorkflow} from './workflows.js';
// Shared within one Node process, including separately constructed engines.
let busy = false;
const safeCodes = new Set(['AI_BUSY','AI_INVALID_RESPONSE','AI_PROVIDER_ERROR','AI_INVALID_INPUT']);
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
function receipt(raw) {
  const inputTokens = count(raw?.inputTokens), outputTokens = count(raw?.outputTokens);
  return {inputTokens,outputTokens,totalTokens:inputTokens === null || outputTokens === null ? null : count(inputTokens+outputTokens),costInr:0,latencyMs:Number.isFinite(raw?.latencyMs) && raw.latencyMs >= 0 ? raw.latencyMs : null};
}
export function createEngine({provider = createOllama(), observability = createObservability(), accounting, resolveWorkflow = getWorkflow} = {}) {
  return Object.freeze({async execute({workflowId,input,user,operationKey} = {}) {
    const workflow = resolveWorkflow(workflowId);
    const billable = workflowId !== 'system.readiness';
    if (billable && (!accounting || !user?.id || !user?.startupId || typeof operationKey !== 'string' || !operationKey.trim() || operationKey.length > 200 || !provider.model)) throw new Error('AI_ACCOUNTING_REQUIRED');
    if (!workflow.validateInput(input)) throw new Error('AI_INVALID_INPUT');
    if (busy) throw new Error('AI_BUSY');
    busy = true;
    const startedAt = new Date().toISOString();
    let outcome, failure, reserved = false, dispatched = false;
    try {
      if (billable) {
        await accounting.reserve(user,{operationKey,workflowId,promptVersion:workflow.version,model:provider.model});
        reserved = true;
      }
      dispatched = true;
      const result = await provider.generate({prompt:workflow.prompt(input),schema:workflow.schema});
      if (!workflow.validateOutput(result?.content)) throw Object.assign(new Error('AI_INVALID_RESPONSE'),{usage:result?.usage});
      outcome = {workflowId,promptVersion:workflow.version,provider:result.provider,model:result.model,output:structuredClone(result.content),usage:receipt(result.usage)};
      if (billable) await accounting.settle(user,{operationKey,state:'confirmed',usage:outcome.usage});
      return outcome;
    } catch (error) {
      if (!dispatched) throw error;
      if (outcome) { failure = Object.assign(new Error('AI_SETTLEMENT_UNCERTAIN'),{usage:outcome.usage,operationKey}); outcome = undefined; throw failure; }
      const code = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'AI_TIMEOUT' : safeCodes.has(error?.message) ? error.message : 'AI_PROVIDER_ERROR';
      failure = Object.assign(new Error(code),{usage:receipt(error?.usage)});
      if (reserved) {
        try { await accounting.settle(user,{operationKey,state:code === 'AI_INVALID_RESPONSE' ? 'failed' : 'uncertain',usage:failure.usage}); }
        catch { failure = Object.assign(new Error('AI_SETTLEMENT_UNCERTAIN'),{usage:failure.usage,operationKey}); }
      }
      throw failure;
    } finally {
      busy = false;
      let status = 'failed';
      try { if (dispatched) status = await observability.record({workflowId,promptVersion:workflow.version,model:outcome?.model,usage:outcome?.usage??failure?.usage,code:failure?.message,startedAt,endedAt:new Date().toISOString()}); } catch {}
      if(outcome) outcome.observability = status;
      if(failure) failure.observability = status;
    }
  }});
}
