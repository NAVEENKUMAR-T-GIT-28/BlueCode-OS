import {assertEndpoint} from './endpoint-policy.js';
import {createTransport} from './transport.js';
import {createSession,session as sharedSession} from './session.js';
import {executionMode} from '../../config/execution-mode.js';

// Foundation only: not connected to the passive application client.
// Fixtures must supply their own fetch implementation; never fall back to network.
let liveClient;
export function createIntegrationClient(options) {
  const {mode,base,fetcher}=executionMode(options);
  if(mode==='live'&&liveClient)return liveClient;
  const session=mode==='live'?sharedSession:createSession();
  if(mode==='passive') return {session,api:async()=>{throw Error('Live API access is disabled');}};
  const transport=createTransport({base:base+'/',fetcher,session});
  const api=async(path,options={})=>{if(mode!=='live')assertEndpoint(path,options.method,options.body);if(mode==='restricted-local'&& !((options.method??'GET').toUpperCase()==='GET'||((options.method??'GET').toUpperCase()==='POST'&&['/auth/login','/auth/logout'].includes(path)))) throw Error('Restricted local mode is read-only');return transport(path,options);};
  const client={session,api};
  if(mode==='live')liveClient=client;
  return client;
}
