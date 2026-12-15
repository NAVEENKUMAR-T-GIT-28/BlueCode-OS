// Cache ownership follows the exact authenticated snapshot, never browser storage.
export function cacheScope(auth) {
  const u=auth.data?.user;
  return !auth.passive && !auth.loading && !auth.error && u?.role==='owner' && u.id && u.startupId ? auth.data : null;
}
export function queryDefaults(){return {queries:{retry:false,refetchOnWindowFocus:false,refetchOnReconnect:false,staleTime:0,gcTime:60_000},mutations:{retry:false}};}
export function retireCache(client){const pending=client.cancelQueries();client.clear();return pending;}
