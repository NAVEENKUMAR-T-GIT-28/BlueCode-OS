import {cacheScope} from './session-cache.js';
// Explicit operation families; callers must validate the server acknowledgement first.
const families=Object.freeze({
  settings:['/settings','/startup'],
  startup:['/startup','/settings','/dashboard'],
  icp:['/icp','/prospects','/dashboard','/subscriptions/usage'],
  evidence:['/prospects'],
  qualification:['/prospects','/leads','/decision-makers','/dashboard','/subscriptions/usage'],
  outreach:['/outreach','/leads','/dashboard','/pipeline','/follow-ups','/subscriptions/usage'],
  followup:['/follow-ups','/outreach','/dashboard','/pipeline'],
  mailbox:['/mail','/settings','/outreach'],
  subscription:['/subscriptions','/dashboard','/next-best-action','/reports']
});
export function invalidationFilter(operation){
  if(!Object.hasOwn(families,operation))throw Error('Unknown invalidation operation');
  const roots=families[operation];
  return {predicate:({queryKey:k})=>Array.isArray(k)&&k.length===2&&k[0]==='founder-read'&&typeof k[1]==='string'&&roots.some(root=>{const path=k[1].split('?')[0];return path===root||path.startsWith(root+'/');}),refetchType:'none'};
}
// Capture before dispatch; never invalidate a replacement session's cache.
export function captureInvalidation(client,auth,getCurrentAuth,operation){
  const filter=invalidationFilter(operation), scope=cacheScope(auth);
  if(!scope||typeof getCurrentAuth!=='function')throw Error('Authenticated invalidation disabled');
  let used=false;
  return async function complete(confirmed){
    if(used||confirmed!==true||cacheScope(getCurrentAuth())!==scope)return false;
    used=true;
    await client.invalidateQueries(filter);
    return true;
  };
}
