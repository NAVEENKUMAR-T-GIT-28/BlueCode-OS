import {randomBytes} from 'node:crypto';
import {createLangSmith} from './langsmith.js';
export function createObservability({env=process.env,fetcher=fetch,logger=console}={}) {
  const mode=env.AI_OBSERVABILITY ?? 'disabled';
  if(mode==='langsmith')return createLangSmith(env,fetcher);
 if(mode==='disabled') return Object.freeze({record:async()=> 'disabled'});
  const fail=()=>{throw new Error('AI_OBSERVABILITY_CONFIGURATION_ERROR');};
  if(mode!=='langfuse'||!['development','test'].includes(env.NODE_ENV??'development')) fail();
  let host; try {host=new URL(env.LANGFUSE_HOST??'http://localhost:3000');} catch {fail();}
  if(host.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(host.hostname)||host.username||host.password||host.pathname!=='/'||host.search||host.hash) fail();
  const pk=env.LANGFUSE_PUBLIC_KEY, sk=env.LANGFUSE_SECRET_KEY;
  if(!pk||!sk||!pk.startsWith('pk-lf-')||!sk.startsWith('sk-lf-')) fail();
  const authorization='Basic '+Buffer.from(`${pk}:${sk}`).toString('base64');
  return Object.freeze({async record({traceId=randomBytes(16).toString('hex'),workflowId,promptVersion,provider,model,usage,code,diagnostic,startedAt,endedAt}) {
    const failed=(reason,status)=>{try {logger.warn(JSON.stringify({code:'AI_TRACE_DELIVERY_FAILED',reason,...(status?{status}:{})}));} catch {} return 'failed';};
    try {
      if (!/^[0-9a-f]{32}$/.test(traceId)) return failed('invalid_trace_id');
      const spanId=randomBytes(8).toString('hex');
      const nanos=value=>(BigInt(Date.parse(value))*1000000n).toString();
      const attributes=[];
      const attr=(key,value)=>attributes.push({key,value});
      const str=(key,value)=>{if(typeof value==='string') attr(key,{stringValue:value});};
      str('langfuse.observation.type','generation');
      str('langfuse.observation.model.name',model);
      str('gen_ai.request.model',model);
      str('langfuse.trace.name',workflowId);
      str('langfuse.observation.metadata.promptVersion',promptVersion);
      str('gen_ai.provider.name',provider);
      const counts={};
      for(const [key,value] of [['input',usage?.inputTokens],['output',usage?.outputTokens],['total',usage?.totalTokens]]) if(Number.isSafeInteger(value)&&value>=0) counts[key]=value;
      str('langfuse.observation.usage_details',JSON.stringify(counts));
      if(usage?.costInr===0) str('langfuse.observation.cost_details',JSON.stringify({total:0}));
      if(['MODEL_MISMATCH','INCOMPLETE_GENERATION','UNEXPECTED_THINKING','INVALID_JSON','INVALID_SCHEMA','CTA_MISMATCH','INVALID_EVIDENCE','UNAUTHORIZED_URL','FOLLOWUP_CONSTRAINT','STORAGE_CONSTRAINT','PROVIDER_MISMATCH'].includes(diagnostic)) str('langfuse.observation.metadata.failureReason',diagnostic);
      if(code){str('langfuse.observation.level','ERROR');str('langfuse.observation.status_message',code);}
      const span={traceId,spanId,name:workflowId,kind:1,startTimeUnixNano:nanos(startedAt),endTimeUnixNano:nanos(endedAt),attributes,status:{code:code?2:1}};
      const payload={resourceSpans:[{resource:{attributes:[{key:'service.name',value:{stringValue:'bluecode-os'}}]},scopeSpans:[{scope:{name:'bluecode.ai'},spans:[span]}]}]};
      const response=await fetcher(host.origin+'/api/public/otel/v1/traces',{method:'POST',redirect:'error',headers:{authorization,'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
      if(!response.ok) return failed('http',response.status);
      const result=await response.json();
      if(!result||typeof result!=='object'||Array.isArray(result)) return failed('invalid_response');
      const partial=result.partialSuccess;
      if(partial&&(Number(partial.rejectedSpans??0)!==0||partial.errorMessage)) return failed('partial_success');
      return 'delivered';
    } catch(error) {return failed(['TimeoutError','AbortError'].includes(error?.name)?'timeout':'transport_or_response');}
  }});
}
