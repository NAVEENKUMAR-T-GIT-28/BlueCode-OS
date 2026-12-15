import {useFounderRead} from '../../shared/hooks/useFounderRead.js';
import {api} from '../../shared/api/client.js';
import {liveApiEnabled} from '../../config/passive.js';
export function useDiscoveryRead(path){
 const query=useFounderRead(path);
 return {data:query.data,error:query.error,loading:liveApiEnabled&&!!path&&query.isPending,retry:()=>liveApiEnabled&&path?query.refetch():undefined};
}
export function write(path,method,body){return api(path,{method,body:JSON.stringify(body)});}
