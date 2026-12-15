import {cacheScope} from './session-cache.js';
export function readEnabled(auth,path){return Boolean(cacheScope(auth)&&typeof auth.read==='function'&&typeof path==='string'&&/^\/(?!\/)/.test(path)&&!/[\\#\s]/.test(path)&&!/^\/auth(?:\/|\?|$)/.test(path));}
export function readOptions(auth,path){return {queryKey:['founder-read',path??null],enabled:readEnabled(auth,path),staleTime:path==='/subscriptions/plans'?30_000:0,queryFn:({signal})=>{if(!readEnabled(auth,path))throw Error('Authenticated read disabled');return auth.read(path,{signal});}};}
