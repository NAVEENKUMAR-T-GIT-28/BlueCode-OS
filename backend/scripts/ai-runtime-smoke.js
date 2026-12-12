import {createEngine} from '../src/ai/runtime/engine.js';
import {createOllama} from '../src/ai/runtime/ollama.js';
import {runtimeConfig} from '../src/ai/runtime/config.js';

// Diagnose the single readiness request without logging URLs, bodies or credentials.
let diagnostic;
async function readinessFetch(url, options) {
 try {
   const response = await fetch(url, options);
   if (!response.ok) diagnostic = 'OLLAMA_HTTP_' + response.status;
   return response;
 } catch (error) {
   if (error.cause?.code === 'ECONNREFUSED') {
     diagnostic = 'OLLAMA_CONNECTION_REFUSED (check OLLAMA_BASE_URL against the local Ollama listener)';
   }
   throw error;
 }
}
const safeCodes = new Set(['AI_CONFIGURATION_ERROR','AI_OBSERVABILITY_CONFIGURATION_ERROR',
 'AI_TIMEOUT','AI_INVALID_RESPONSE','AI_PROVIDER_ERROR','AI_BUSY']);
try {
 const provider=createOllama({config:runtimeConfig(),fetcher:readinessFetch});
 const result=await createEngine({provider}).execute({workflowId:'system.readiness',input:{}});
 console.log(JSON.stringify(result,null,2));
 if(result.observability!=='delivered') process.exitCode=1;
} catch(error) {
 const code = safeCodes.has(error.message) ? error.message : 'AI_SMOKE_FAILED';
 console.error('AI smoke failed:',code==='AI_PROVIDER_ERROR' && diagnostic ? diagnostic : code);
 process.exitCode=1;
}
