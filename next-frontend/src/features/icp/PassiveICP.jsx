"use client";
import ICPSkeleton from "./ICPSkeleton.jsx";
import {useSearchParams} from "next/navigation";
import {useFounderRead} from '../../shared/hooks/useFounderRead.js';
import {useAuth} from '../auth/AuthProvider.jsx';
function useICPRead(path){const q=useFounderRead(path);return {data:q.data,error:q.error,loading:q.isPending,retry:q.refetch};}
function retryAll(requests){return Promise.allSettled(requests.map(r=>Promise.resolve().then(()=>r.retry())));}
import {liveApiEnabled} from '../../config/passive.js';
import {selectProfile,profileView,profileCapacity} from './icp-api.js';
import ICPBuilder from "./ICPBuilder.jsx";
import ICPReview from "./ICPReview.jsx";
function PassiveView({review=false,manage=false}){const selected=useSearchParams().get("profile");const props={startup:{},account:{},icp:null,manageIcp:manage,icpProfiles:[],icpCapacity:0,canCreateIcp:false,selectedIcp:selected,saveIcp:async()=>{throw Error("Live API access is disabled");},approveIcp:async()=>{throw Error("Live API access is disabled");}};return <><p role="status">Passive mode — saved profiles and writes are unavailable.</p>{review?<ICPReview {...props}/>:<ICPBuilder {...props}/>}</>;}

export default function PassiveICP({review=false,manage=false}){
 const auth=useAuth();
 const active=typeof auth.read==='function'&&!auth.passive;
 return manage&&(active||liveApiEnabled)?<WorkspaceICP review={review} writable={typeof auth.icpAction==='function'}/>:active&&!manage?<OnboardingICP review={review}/>:<PassiveView review={review} manage={manage}/>;
}
function WorkspaceICP({review,writable=false}){
 const auth=useAuth();
 const params=useSearchParams();
 const selected=params.get('profile');
 const editing=writable&&params.get('mode')==='edit';
 const profiles=useICPRead('/icp/profiles');
 const context=useICPRead('/icp?view=founder');
 const current=useICPRead('/subscriptions/current');
 const catalog=useICPRead('/subscriptions/plans');
 const requests=[profiles,context,current,catalog];
 if(requests.some(r=>r.loading))return <ICPSkeleton review={review} editing={editing||selected==='new'}/>;
 if(requests.some(r=>r.error||!r.data)||!Array.isArray(profiles.data.items)||!Array.isArray(catalog.data.plans))return <div className="form-card" role="alert">ICP workspace unavailable. <button className="button button-secondary" onClick={()=>retryAll(requests)}>Retry</button></div>;
 const items=profiles.data.items;
 const row=selectProfile(items,selected);
 const capacity=profileCapacity(current.data,catalog.data.plans);
 const canCreate=capacity!==null&&items.length<capacity;
 const startup=context.data.startup||{};
 const props={startup:{...startup,problemSolved:startup.problemSolved??startup.problem_solved},account:{},icp:profileView(row),manageIcp:true,icpProfiles:items,icpCapacity:capacity,writable,canCreateIcp:canCreate&&writable,selectedIcp:selected,editing,
 saveIcp:async criteria=>{if(!writable)throw Error("ICP writes are disabled");if(!row&&!(selected==='new'&&canCreate))throw Error('Select a valid profile or create a new one.');const result=await auth.icpAction('save',true,row,criteria);await profiles.retry();return result;},
 approveIcp:async()=>{if(!writable)throw Error("ICP writes are disabled");await auth.icpAction('approve',true,row);await profiles.retry();}};
 return review?<ICPReview key={row?.id+':'+row?.updated_at} {...props}/>:<ICPBuilder key={(row?.id??selected??'empty')+':'+(row?.updated_at??'')+':'+editing} {...props}/>;
}

function OnboardingICP({review}){
 const auth=useAuth();
 const context=useICPRead('/icp?view=founder');
 if(context.loading)return <ICPSkeleton review={review} editing={!review}/>;
 if(context.error||!context.data?.startup||!Object.hasOwn(context.data,'icp'))return <div role="alert">ICP context unavailable. <button onClick={()=>retryAll([context])}>Retry</button></div>;
 const disabled=async()=>{throw Error('ICP writes are disabled');};
 const props={startup:context.data.startup,account:{},icp:profileView(context.data.icp),manageIcp:false,writable:typeof auth.icpAction==='function',saveIcp:typeof auth.icpAction==='function'?async criteria=>{const result=await auth.icpAction('save',false,context.data.icp,criteria);await context.retry();return result;}:disabled,approveIcp:typeof auth.icpAction==='function'?async()=>{await auth.icpAction('approve',false,context.data.icp);await context.retry();}:disabled};
 return <><p role="status">Saved ICP context is available.</p>{review?<ICPReview {...props}/>:<ICPBuilder {...props}/>}</>;
}
