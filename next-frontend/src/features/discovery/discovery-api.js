import {useFounderRead} from '../../shared/hooks/useFounderRead.js';
import {api} from '../../shared/api/client.js';
import {discoveryReadState} from './read-state.mjs';
import {liveApiEnabled} from '../../config/passive.js';
export function useDiscoveryRead(path){
 const query=useFounderRead(path);
 return discoveryReadState(query,path,liveApiEnabled);
}
export function write(path,method,body){return api(path,{method,body:JSON.stringify(body)});}
