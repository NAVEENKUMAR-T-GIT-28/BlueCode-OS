import {aiError} from './errors.js';
import {aiConfig} from './config.js';

function requireDevelopment(code) {
  if (!['development','test'].includes(process.env.NODE_ENV ?? 'development')) throw aiError(code);
}

export function selectProvider(config=aiConfig()) {
  if (config.mode==='invalid') throw aiError('AI_CONFIGURATION_ERROR');
  if (config.mode==='mock') return mockProvider;
  if (config.mode==='real') return ollamaProvider(config.options);
  throw aiError('AI_DISABLED');
}

export const zeroUsage={inputTokens:0,outputTokens:0,totalTokens:0};
export const unknownUsage={inputTokens:null,outputTokens:null,totalTokens:null};
export const mockProvider={
  async healthCheck(){requireDevelopment('AI_MOCK_FORBIDDEN');return true;},
  async generate({workflow,context}){
    requireDevelopment('AI_MOCK_FORBIDDEN');
    return {provider:'mock',model:null,content:workflow.mock(context),usage:zeroUsage};
  }
};

function tokens(value) {
  return Number.isSafeInteger(value) && value>=0 ? value : null;
}
export function ollamaProvider(options) {
  requireDevelopment('AI_DISABLED');
  if (!options) throw aiError('AI_CONFIGURATION_ERROR');
  async function call(path,body,signal) {
    requireDevelopment('AI_DISABLED');
    const timer=AbortSignal.timeout(body?options.timeout:Math.min(2500,options.timeout));
    try {
      const response=await fetch(new URL(path,options.base),{
        method:body?'POST':'GET',redirect:'error',headers:{'Content-Type':'application/json'},
        body:body && JSON.stringify(body),signal:signal?AbortSignal.any([timer,signal]):timer
      });
      if (!response.ok) {
        const details=await response.json().catch(()=>null);
        const code=response.status===404?'AI_MODEL_NOT_FOUND':
          response.status<500 && response.status!==429?'AI_CONFIGURATION_ERROR':'AI_PROVIDER_UNAVAILABLE';
        throw Object.assign(aiError(code),{usage:reportedUsage(details)});
      }
      return await response.json();
    } catch (error) {
      if (signal?.aborted) throw aiError('AI_CANCELLED');
      if (timer.aborted) throw aiError('AI_TIMEOUT');
      if (error.name==='HttpError') throw error;
      throw aiError(error instanceof SyntaxError?'AI_INVALID_RESPONSE':'AI_PROVIDER_UNAVAILABLE');
    }
  }
  return {
    async healthCheck(){
      const result=await call('/api/tags');
      const validName=value=>typeof value==='string' && value.trim().length>0;
      if (!Array.isArray(result?.models) || !result.models.every(m=>validName(m?.name)||validName(m?.model))) {
        throw aiError('AI_INVALID_RESPONSE');
      }
      return result.models.some(m=>m.name===options.model || m.model===options.model);
    },
    async generate({workflow,context,signal,onUsage}){
      const body={model:options.model,stream:false,think:false,
        messages:workflow.messages(context),format:workflow.schema,keep_alive:options.keepAlive,
        options:{num_ctx:options.context,num_predict:options.output,temperature:options.temperature}};
      let result;
      try {
        result=await call('/api/chat',body,signal);
      } catch (error) {
        if (error.usage) await captureUsage(error.usage,onUsage);
        throw error;
      }
      const usage=reportedUsage(result);
      // Persist the provider receipt before parsing or handing off the draft.
      await captureUsage(usage,onUsage);
      let content;
      try {
        if (result?.done===true && result.done_reason!=='length') content=JSON.parse(result.message.content);
      } catch { /* Preserve reported usage even when the content cannot be parsed. */ }
      if (!content || (workflow.output && !workflow.output.safeParse(content).success)) {
        throw Object.assign(aiError('AI_INVALID_RESPONSE'),{usage});
      }
      return {provider:'ollama',model:options.model,usage,content};
    }
  };
}

async function captureUsage(usage,onUsage) {
  if (!onUsage) return;
  try {
    await onUsage(usage);
  } catch {
    throw Object.assign(aiError('AI_USAGE_RECORD_FAILED'),{usage});
  }
}

function reportedUsage(result) {
  const inputTokens=tokens(result?.prompt_eval_count),outputTokens=tokens(result?.eval_count);
  const totalTokens=inputTokens==null || outputTokens==null ? null : tokens(inputTokens+outputTokens);
  return {inputTokens,outputTokens,totalTokens};
}
