import {createTransport} from './transport.js';
import {createSession} from './session.js';
import {API_BASE} from '../../config/ports.js';

// Foundation only: not connected to the passive application client.
// Fixtures must supply their own fetch implementation; never fall back to network.
export function createIntegrationClient({mode='passive', base=API_BASE, fixtureFetch}={}) {
  const session=createSession();
  if(mode==='passive') return {session,api:async()=>{throw Error('Live API access is disabled');}};
  if(mode!=='fixture' || typeof fixtureFetch!=='function') throw Error('Integration mode not authorized');
  if(base!==API_BASE) throw Error('Unexpected API base');
  const api=createTransport({base:base+'/',fetcher:fixtureFetch,session});
  return {session,api};
}
