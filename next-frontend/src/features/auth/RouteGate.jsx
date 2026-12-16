"use client";
import {useEffect} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {useAuth} from './AuthProvider.jsx';
import {routeAccess} from './route-policy.js';
export default function RouteGate({children,area}) {
  const auth=useAuth();
  const pathname=usePathname();
  const router=useRouter();
  const scope=area==='public' ? (pathname==='/login'?'login':(pathname==='/onboarding'||pathname?.startsWith('/onboarding/'))?'onboarding':'public') : area;
  const destination=routeAccess(auth,scope);
  useEffect(()=>{if(destination?.startsWith('/')) router.replace(destination);},[destination,router]);
  if(destination==='error') return <main role="alert">{auth.error?.message==='Logout unconfirmed'?<><p>Logout could not be confirmed. Workspace access is locked.</p><button type="button" onClick={()=>auth.logout().catch(()=>{})}>Retry logout</button></>:<><p>Session unavailable.</p><button type="button" onClick={()=>auth.refresh().catch(()=>{})}>Retry session</button><button type="button" onClick={()=>router.replace('/login')}>Go to login</button></>}</main>;
  if(destination) return <main role="status">Checking session…</main>;
  return children;
}
