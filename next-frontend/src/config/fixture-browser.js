import {FIXTURE_API_BASE} from './execution-mode.js';
export function fixtureBrowserOptions(origin,fetcher){
 if(origin!=='http://127.0.0.1:5172'||typeof fetcher!=='function')throw Error('Fixture browser origin rejected');
 return {mode:'fixture',base:FIXTURE_API_BASE,fixtureFetch(url,options){
  const target=new URL(url);if(target.origin!=='http://127.0.0.1:4199'||!target.pathname.startsWith('/api/'))throw Error('Fixture target rejected');
  return fetcher(target,options);
 }};
}
