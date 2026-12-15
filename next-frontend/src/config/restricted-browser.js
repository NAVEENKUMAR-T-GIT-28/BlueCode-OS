import {API_BASE} from './ports.js';
// No implicit network target. A production build cannot opt into the disposable stack.
export function browserMode({restricted,fixture,live,development}) {
 if([restricted,fixture,live].some(flag=>flag!==undefined&&flag!=='0'&&flag!=='1'))
   throw Error('Invalid browser execution mode');
 if(live==='1'){if(!development||fixture==='1'||restricted==='1')throw Error('Live mode requires exclusive local development');return 'live';}
 if(fixture==='1'&&!development)throw Error('Fixture browser requires isolated development');
 if(restricted==='1'){
   if(!development||fixture==='1')throw Error('Restricted browser requires isolated development');
   return 'restricted-local';
 }
 return fixture==='1'?'fixture':'passive';
}
export function restrictedBrowserOptions(origin,fetcher){
 if(origin!=='http://127.0.0.1:5172'||typeof fetcher!=='function')throw Error('Restricted browser origin rejected');
 return {mode:'restricted-local',base:API_BASE,authorization:'read-only-local-test',localFetch:fetcher};
}
export function restrictedCapabilities(value){
 const {passive,loading,data,error,read,isCurrent,refresh,login,logout}=value;
 return Object.freeze({passive,loading,data,error,read,isCurrent,refresh,login,logout});
}

export function liveBrowserOptions(origin,fetcher){
 if(origin!=='http://127.0.0.1:5172'||typeof fetcher!=='function')throw Error('Live browser origin rejected');
 return {mode:'live',base:API_BASE,authorization:'full-local-development',localFetch:fetcher};
}
