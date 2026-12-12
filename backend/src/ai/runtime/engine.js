import {createOllama} from './ollama.js';
import {getWorkflow} from './workflows.js';
// Shared within one Node process, including separately constructed engines.
let busy = false;
const safeCodes = new Set(['AI_BUSY','AI_INVALID_RESPONSE','AI_PROVIDER_ERROR','AI_INVALID_INPUT']);
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
function receipt(raw) {
  const inputTokens = count(raw?.inputTokens), outputTokens = count(raw?.outputTokens);
  return {inputTokens,outputTokens,totalTokens:inputTokens === null || outputTokens === null ? null : count(inputTokens+outputTokens),costInr:0,latencyMs:Number.isFinite(raw?.latencyMs) && raw.latencyMs >= 0 ? raw.latencyMs : null};
}
export function createEngine({provider = createOllama()} = {}) {
  return Object.freeze({async execute({workflowId,input} = {}) {
    const workflow = getWorkflow(workflowId);
    if (!workflow.validateInput(input)) throw new Error('AI_INVALID_INPUT');
    if (busy) throw new Error('AI_BUSY');
    busy = true;
    try {
      const result = await provider.generate({prompt:workflow.prompt(input),schema:workflow.schema});
      if (!workflow.validateOutput(result?.content)) throw Object.assign(new Error('AI_INVALID_RESPONSE'),{usage:result?.usage});
      return {workflowId,promptVersion:workflow.version,provider:result.provider,model:result.model,output:{status:result.content.status},usage:receipt(result.usage)};
    } catch (error) {
      const code = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'AI_TIMEOUT' : safeCodes.has(error?.message) ? error.message : 'AI_PROVIDER_ERROR';
      throw Object.assign(new Error(code),{usage:receipt(error?.usage)});
    } finally { busy = false; }
  }});
}
