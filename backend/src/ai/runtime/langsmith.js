// A missing transport cannot activate live tracing. Never serialize raw events.
export function createLangSmith(env,fetcher){
  if(env.NODE_ENV!=='test'||!env.LANGSMITH_API_KEY||!env.LANGSMITH_PROJECT||
    typeof fetcher!=='function'||fetcher===globalThis.fetch)throw Error('AI_OBSERVABILITY_CONFIGURATION_ERROR');
  return Object.freeze({async record({traceId,workflowId,startedAt,endedAt,usage,code}){
    try{
      if(!/^[a-f0-9]{32}$/.test(traceId))return 'failed';
      const id=traceId.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
      const headers={'x-api-key':env.LANGSMITH_API_KEY,'Content-Type':'application/json'};
      const send=async(method,path,data)=>{
        const response=await fetcher('https://api.smith.langchain.com/runs'+path,
          {method,headers,body:JSON.stringify(data),signal:AbortSignal.timeout(3000),redirect:'error'});
        if(!response.ok)throw Error();
      };
      const name=['outreach.generate','intelligence.icp_fit','system.readiness'].includes(workflowId)?workflowId:'ai';
      await send('POST','',{id,name,run_type:'llm',session_name:env.LANGSMITH_PROJECT,start_time:startedAt,inputs:{}});
      const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
      await send('PATCH','/'+id,{end_time:endedAt,outputs:{success:!code,inputTokens:count(usage?.inputTokens),
        outputTokens:count(usage?.outputTokens),cachedInputTokens:count(usage?.cachedInputTokens)}});
      return 'delivered';
    }catch{return 'failed';}
  }});
}
