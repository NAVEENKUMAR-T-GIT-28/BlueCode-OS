import {createEngine} from '../src/ai/runtime/engine.js';
try {
 const result=await createEngine().execute({workflowId:'system.readiness',input:{}});
 console.log(JSON.stringify(result,null,2));
 if(result.observability!=='delivered') process.exitCode=1;
} catch(error) { console.error('AI smoke failed:',error.message==='AI_TIMEOUT'?'AI_TIMEOUT':'AI_SMOKE_FAILED');process.exitCode=1; }
