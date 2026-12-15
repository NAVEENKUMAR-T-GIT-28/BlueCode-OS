'use client';
import {useFounderRead} from '../../shared/hooks/useFounderRead.js';
import {api} from '../../shared/api/client.js';
export function useAuth(){const q=useFounderRead('/auth/me');return {...q,passive:false,loading:q.isPending,refresh:q.refetch,logout:async()=>{await api('/auth/logout',{method:'POST'});await q.refetch();}};}
