import {useEffect,useState} from 'react';
export function useAdminData(load, key, enabled=true){
 const [version,setVersion]=useState(0),[state,setState]=useState({});
 const identity=JSON.stringify([key,version,enabled]);
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();
  Promise.resolve().then(()=>{
   controller.signal.throwIfAborted();
   return load(controller.signal);
  }).then(data=>{
   if(!controller.signal.aborted)setState({identity,data});
  }).catch(error=>{if(!controller.signal.aborted)setState({identity,error:error.message});});
  return ()=>controller.abort();
 },[identity]);
 return {...(state.identity===identity?state:{}),retry:()=>setVersion(v=>v+1)};
}
