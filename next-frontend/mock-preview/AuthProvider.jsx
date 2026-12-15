'use client';
import {useFounderRead} from '../../shared/hooks/useFounderRead.js';
import {api} from '../../shared/api/client.js';
export function useAuth(){const q=useFounderRead('/auth/me');return {...q,passive:false,loading:q.isPending,refresh:q.refetch,login:async(email,password)=>{await api('/auth/login',{method:'POST',body:JSON.stringify({email,password})});const result=await q.refetch();return result?.data??result;},register:async()=>{throw Error("Registration disabled in mock preview");},logout:async()=>{}};}
export function AuthProvider({children}){return children;}
