import {api} from '../../shared/api/client.js';
import {liveApiEnabled} from '../../config/passive.js';
export {api};
export const post=(path,body)=>api(path,{method:'POST',body:JSON.stringify(body)});
export const disconnectGmail=()=>post('/mail/auth/disconnect',{});
export async function startGmailConnection(){
 if(!liveApiEnabled) throw Error('Gmail authorization is disabled in passive mode');
 const {url,state}=await post('/mail/auth/connect',{});
 const consent=new URL(url);
 if(consent.origin!=='https://accounts.google.com'||consent.pathname!=='/o/oauth2/v2/auth'||!state||consent.searchParams.get('state')!==state)
  throw Error('Gmail consent response invalid.');
 if(new URL(consent.searchParams.get('redirect_uri')).origin===location.origin)
  sessionStorage.setItem('bluecode.gmail.oauth.state',state);
 window.location.assign(consent.href);
}
