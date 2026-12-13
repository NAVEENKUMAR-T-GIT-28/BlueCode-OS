import {normalizeTokenUsage} from './provider.js';

// Chat Completions strict structured outputs require an object root.
// Fit uses two mutually exclusive status objects. Unwrap only this transport envelope.
function wireSchema(schema) {
  if (!schema.oneOf) return schema;
  // Keep uniqueness and string length checks in the authoritative workflow
  // validator. They are outside the portable strict transport subset.
  const branches=structuredClone(schema.oneOf);
  for(const branch of branches){
    delete branch.properties.evidenceReferences.uniqueItems;
    delete branch.properties.reasoning.minLength;
    delete branch.properties.reasoning.maxLength;
    delete branch.properties.missingInformation.items.minLength;
    delete branch.properties.missingInformation.items.maxLength;
  }
  return {type:'object',properties:{result:{anyOf:branches}},required:['result'],additionalProperties:false};
}

export function chatUsage(raw,latencyMs) {
  const unknown={inputTokens:null,outputTokens:null,totalTokens:null,cachedInputTokens:null,latencyMs};
  try {
    const usage=normalizeTokenUsage({inputTokens:raw?.prompt_tokens,outputTokens:raw?.completion_tokens,
      totalTokens:raw?.total_tokens,cachedInputTokens:raw?.prompt_tokens_details?.cached_tokens});
    const reasoning=raw?.completion_tokens_details?.reasoning_tokens;
    if(reasoning!=null&&(!Number.isSafeInteger(reasoning)||reasoning<0||usage.outputTokens===null||reasoning>usage.outputTokens))return unknown;
    // Reasoning is already included in completion_tokens.
    return {...usage,latencyMs};
  } catch {return unknown;}
}

// Activation is deliberately gated. No default network transport or provider model.
export function createOpenAI({config,fetcher,key}) {
  if(!config?.fixtureOnly||typeof fetcher!=='function'||fetcher===globalThis.fetch||!key)
    throw Error('AI_CONFIGURATION_ERROR');
  const {model,input,output,temperature,priceVersion,timeout}=config;
  const generation=Object.freeze({api:'chat.completions.strict.v1',input,output,temperature,priceVersion});
  return Object.freeze({name:'openai',model,generation,async generate({prompt,schema}){
    const started=performance.now();
    const body={model,messages:[{role:'user',content:prompt}],store:false,n:1,stream:false,
      max_completion_tokens:output,temperature,response_format:{type:'json_schema',
        json_schema:{name:'workflow_result',strict:true,schema:wireSchema(schema)}}};
    let response;
    try { response=await fetcher('https://api.openai.com/v1/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)}); }
    catch(error){
      const timeoutFailure=['TimeoutError','AbortError'].includes(error?.name);
      throw Object.assign(Error(timeoutFailure?'AI_TIMEOUT':'AI_PROVIDER_ERROR'),{name:timeoutFailure?'TimeoutError':'Error'});
    }
    let data;
    try{data=await response.json();}catch{throw Error('AI_PROVIDER_ERROR');}
    const usage=chatUsage(data?.usage,performance.now()-started);
    if(!response.ok)throw Object.assign(Error(response.status===429?'AI_BUSY':'AI_PROVIDER_ERROR'),{usage});
    const choice=data?.choices?.[0];
    try{
      if(data.model!==model||data.choices.length!==1||choice.finish_reason!=='stop'||choice.message.refusal||
        typeof choice.message.content!=='string')throw Error();
      const parsed=JSON.parse(choice.message.content);
      if(schema.oneOf&&(!parsed?.result||Object.keys(parsed).length!==1))throw Error();
      return {provider:'openai',model,content:schema.oneOf?parsed.result:parsed,usage};
    }catch{throw Object.assign(Error('AI_INVALID_RESPONSE'),{usage});}
  }});
}
