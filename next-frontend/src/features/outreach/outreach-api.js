import {api} from '../../shared/api/client.js';
import {liveApiEnabled} from '../../config/passive.js';
export {api};
export const post=(path,body)=>api(path,{method:'POST',body:JSON.stringify(body)});
export const disconnectGmail=()=>post('/mail/auth/disconnect',{});
export async function startGmailConnection(){
 if(!liveApiEnabled) throw Error('Gmail authorization is disabled in passive mode');
 throw Error('Gmail browser callback integration is not authorized');
}
