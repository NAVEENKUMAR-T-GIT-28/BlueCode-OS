import {createHmac,randomUUID} from 'node:crypto';

export async function exportRun(trace,userId,run,attempt) {
  if (!trace) return;
  try {
    const end=new Date(), timestamp=end.toISOString();
    const startTime=new Date(end.getTime()-run.latencyMs).toISOString();
    const metadata={provider:attempt.provider,model:attempt.model,workflow:run.workflow,
      outcome:run.outcome,latencyMs:run.latencyMs,fallback:run.fallback,...run.usage};
    const user=createHmac('sha256',trace.secret).update('bluecode-founder:'+userId).digest('hex');
    const event=(type,body)=>({id:randomUUID(),timestamp,type,body});
    const batch=[event('trace-create',{id:run.runId,timestamp:startTime,name:run.workflow,userId:user,metadata}),
      event('generation-create',{id:run.runId,traceId:run.runId,name:run.workflow,startTime,endTime:timestamp,
        model:attempt.model??undefined,metadata,usage:Object.fromEntries(
          [['input',run.usage.inputTokens],['output',run.usage.outputTokens],['total',run.usage.totalTokens]]
            .filter(([,value])=>value!=null))})];
    const response=await fetch(new URL('/api/public/ingestion',trace.base),{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(trace.timeout),headers:{'Content-Type':'application/json',
        Authorization:'Basic '+Buffer.from(trace.publicKey+':'+trace.secret).toString('base64')},
      body:JSON.stringify({batch})});
    if (!response.ok) {
      await response.body?.cancel();
      console.warn('Langfuse export rejected',{runId:run.runId,status:response.status});
      return;
    }
    const result=await response.json();
    if (!Array.isArray(result.errors) || result.errors.length ||
        !batch.every(event=>result.successes?.some(item=>item.id===event.id))) {
      console.warn('Langfuse ingestion incomplete',{runId:run.runId});
    }
  } catch {
    console.warn('Langfuse export unavailable',{runId:run.runId});
  }
}
