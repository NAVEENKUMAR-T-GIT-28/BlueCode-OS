"use client";
import {useRef,useState} from "react";
import DashboardSkeleton from "./DashboardSkeleton.jsx";
import { LoadingState, StateMessage } from "../../shared/components/ui/AsyncStates.jsx";
export function RequestState({request,scope="dashboard"}) {
 const [retrying,setRetrying]=useState(false),[failed,setFailed]=useState(false);
 const busy=useRef(false);
 async function retry(){
  if(busy.current||typeof request.refetch!=="function")return;
  busy.current=true;setRetrying(true);setFailed(false);
  try{const result=await request.refetch();if(result?.error||result?.isError)setFailed(true);}
  catch{setFailed(true);}
  finally{busy.current=false;setRetrying(false);}
 }
 if(request.isPending&&!request.error&&!failed)return scope==="dashboard"?<DashboardSkeleton/>:<LoadingState variant="compact" label="Loading results"/>;
 return <StateMessage kind="error" title={scope==="dashboard"?"Workspace metrics unavailable":"Results unavailable"} detail={failed?"Refresh failed. Please try again.":"The requested data could not be loaded."} action={<button type="button" disabled={retrying||typeof request.refetch!=="function"} onClick={retry}>{retrying?"Retrying…":"Retry"}</button>}/>;
}
