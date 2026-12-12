import {fitWorkflow} from './icp-fit.js';
// Internal allowlist. Only readiness and development ICP fit are enabled.
const freeze = value => { if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); } return value; };
const definitions = freeze({
  'intelligence.icp_fit': fitWorkflow,
  'system.readiness': {
    version: '1',
    schema: {type:'object', properties:{status:{type:'string',enum:['ready']}}, required:['status'], additionalProperties:false},
    validateInput: input => input !== null && typeof input === 'object' && !Array.isArray(input) && Object.getPrototypeOf(input) === Object.prototype && Reflect.ownKeys(input).length === 0,
    prompt: () => 'Return only a JSON object with status ready.',
    validateOutput: output => output !== null && typeof output === 'object' && !Array.isArray(output) && Reflect.ownKeys(output).length === 1 && Object.hasOwn(output,'status') && output.status === 'ready'
  }
});
export function getWorkflow(id) {
  if (typeof id !== 'string' || !Object.hasOwn(definitions,id)) throw new Error('AI_WORKFLOW_DISABLED');
  return definitions[id];
}
