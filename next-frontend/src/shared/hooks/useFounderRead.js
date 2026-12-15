"use client";
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../../features/auth/AuthProvider.jsx';
import {readOptions} from '../query/read-policy.js';
export function useFounderRead(path){
  const options=readOptions(useAuth(),path);
  const query=useQuery(options);
  if(!options.enabled)return {enabled:false,data:undefined,error:null,isPending:false,refetch:async()=>{throw Error('Live API access is disabled');}};
  return {...query,enabled:true,refetch:async()=>query.refetch({throwOnError:true})};
}
