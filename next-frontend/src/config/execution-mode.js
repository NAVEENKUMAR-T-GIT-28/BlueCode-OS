import {API_BASE} from './ports.js';
export const FIXTURE_API_BASE='http://127.0.0.1:4199/api';
// Explicit selection only. Browser activation is deferred to isolated launchers.
export function executionMode({mode='passive',base,fixtureFetch,localFetch,authorization}={}) {
  if(mode==='passive') {
    if(base!==undefined||fixtureFetch!==undefined||localFetch!==undefined||authorization!==undefined) throw Error('Passive mode cannot accept a transport');
    return Object.freeze({mode,base:null});
  }
  if(mode==='fixture'&&typeof fixtureFetch==='function'&&localFetch===undefined&&authorization===undefined) {
    // Existing injected unit fixtures use the canonical URL without network.
    if(base!==undefined&&base!==API_BASE&&base!==FIXTURE_API_BASE) throw Error('Unexpected API base');
    return Object.freeze({mode,base:base??API_BASE,fetcher:fixtureFetch});
  }
  if(mode==='live'&&base===API_BASE&&typeof localFetch==='function'&&authorization==='full-local-development'&&fixtureFetch===undefined) return Object.freeze({mode,base,fetcher:localFetch});
  if(mode==='restricted-local'&&base===API_BASE&&typeof localFetch==='function'&&authorization==='read-only-local-test'&&fixtureFetch===undefined) {
    return Object.freeze({mode,base,fetcher(url,options){
      const target=new URL(url);
      if(target.origin!=='http://127.0.0.1:4000'||!target.pathname.startsWith('/api/')||target.username||target.password) throw Error('Restricted target rejected');
      return localFetch(target,options);
    }});
  }
  throw Error('Integration mode not authorized');
}
