'use client';
import {useState,useEffect,useCallback,useRef} from 'react';
import {api} from '../api/client.js';
export function useFounderRead(path){
 const [state,setState]=useState({path:null});const active=useRef(null);
 const refetch=useCallback(async()=>{if(!path)return;active.current?.abort();const controller=new AbortController();active.current=controller;setState(s=>({...s,path,isPending:true,error:null}));try{const data=await api(path,{signal:controller.signal});if(!controller.signal.aborted)setState({path,data,error:null,isPending:false});return {data};}catch(error){if(!controller.signal.aborted)setState({path,error,isPending:false});return {error};}},[path]);
 useEffect(()=>{refetch();return()=>active.current?.abort();},[refetch]);
 return {...(state.path===path?state:{isPending:!!path}),refetch};
}
