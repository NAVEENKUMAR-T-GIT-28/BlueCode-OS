"use client";
import {useEffect,useMemo} from 'react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cacheScope,queryDefaults,retireCache} from './session-cache.js';
let nextCacheKey=0;
export function SessionQueryProvider({children,auth}) {
  const scope=cacheScope(auth);
  const {client,key}=useMemo(()=>({client:new QueryClient({defaultOptions:queryDefaults()}),key:++nextCacheKey}),[scope]);
  useEffect(()=>()=>{void retireCache(client);},[client]);
  return <QueryClientProvider key={key} client={client}>{children}</QueryClientProvider>;
}
