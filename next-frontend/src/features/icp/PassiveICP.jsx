"use client";
import ICPSkeleton from "./ICPSkeleton.jsx";
import {useSearchParams} from "next/navigation";
import {useDiscoveryRead} from '../discovery/discovery-api.js';
import {liveApiEnabled} from '../../config/passive.js';
import {selectProfile,profileView,profileCapacity,saveRequest,approveRequest,execute} from './icp-api.js';
import ICPBuilder from "./ICPBuilder.jsx";
import ICPReview from "./ICPReview.jsx";
function PassiveView({review=false,manage=false}){const selected=useSearchParams().get("profile");const props={startup:{},account:{},icp:null,manageIcp:manage,icpProfiles:[],icpCapacity:0,canCreateIcp:false,selectedIcp:selected,saveIcp:async()=>{throw Error("Live API access is disabled");},approveIcp:async()=>{throw Error("Live API access is disabled");}};return <><p role="status">Passive mode — saved profiles and writes are unavailable.</p>{review?<ICPReview {...props}/>:<ICPBuilder {...props}/>}</>;}

export default function PassiveICP({review=false,manage=false}){
 return manage&&liveApiEnabled?<WorkspaceICP review={review}/>:<PassiveView review={review} manage={manage}/>;
}
function WorkspaceICP({review}){
 const params=useSearchParams();
 const selected=params.get('profile');
 const editing=params.get('mode')==='edit';
 const profiles=useDiscoveryRead('/icp/profiles');
 const context=useDiscoveryRead('/icp?view=founder');
 const current=useDiscoveryRead('/subscriptions/current');
 const catalog=useDiscoveryRead('/subscriptions/plans');
 const requests=[profiles,context,current,catalog];
 if(requests.some(r=>r.loading))return <ICPSkeleton review={review} editing={editing||selected==='new'}/>;
 if(requests.some(r=>r.error||!r.data)||!Array.isArray(profiles.data.items)||!Array.isArray(catalog.data.plans))return <div className="form-card" role="alert">ICP workspace unavailable. <button className="button button-secondary" onClick={()=>requests.forEach(r=>r.retry())}>Retry</button></div>;
 const items=profiles.data.items;
 const row=selectProfile(items,selected);
 const capacity=profileCapacity(current.data,catalog.data.plans);
 const canCreate=capacity!==null&&items.length<capacity;
 const startup=context.data.startup||{};
 const props={startup:{...startup,problemSolved:startup.problemSolved??startup.problem_solved},account:{},icp:profileView(row),manageIcp:true,icpProfiles:items,icpCapacity:capacity,canCreateIcp:canCreate,selectedIcp:selected,editing,
 saveIcp:async criteria=>{if(!row&&!(selected==='new'&&canCreate))throw Error('Select a valid profile or create a new one.');const result=await execute(saveRequest(true,row,criteria));if(!result?.icp?.id||!result.icp.updated_at||(row&&result.icp.id!==row.id))throw Error('Save not confirmed. Reload the profile.');await profiles.retry();return result.icp;},
 approveIcp:async()=>{const result=await execute(approveRequest(true,row));if(result?.icp?.id!==row?.id||result?.icp?.is_approved!==true)throw Error('Approval not confirmed.');await profiles.retry();}};
 return review?<ICPReview key={row?.id+':'+row?.updated_at} {...props}/>:<ICPBuilder key={(row?.id??selected??'empty')+':'+(row?.updated_at??'')+':'+editing} {...props}/>;
}
