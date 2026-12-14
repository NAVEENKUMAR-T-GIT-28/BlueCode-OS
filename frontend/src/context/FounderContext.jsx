import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { api, clearSession, founderToken, subscribeFounderSession } from '../api';
import { PrototypeContext, usePrototype } from './PrototypeContext';

export const live = true;
export const write = (path, method, body) => api(path,{method,body:JSON.stringify(body)});

// Associate results with their request so navigation never renders a previous tenant/page.
export function useFounderRead(path) {
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState(null);
  const key=path && path+'#'+revision;
  useEffect(()=>{
    if(!live || !path) return;
    let current=true;
    const controller=new AbortController();
    api(path,{signal:controller.signal}).then(data=>{if(current)setResult({key,data})})
      .catch(error=>{if(current)setResult({key,error})});
    return ()=>{current=false;controller.abort()};
  },[path,key]);
  return {...(result?.key===key?result:{}),loading:live&&!!path&&result?.key!==key,retry:()=>setRevision(n=>n+1)};
}
export function RequestState({request}) {
  if(request.error) return <p role="alert">{request.error.message} <button onClick={request.retry}>Retry</button></p>;
  if(request.loading) return <p role="status">Loading…</p>;
  return null;
}

const publicPaths=['/','/login','/about','/contact','/platform-terms','/privacy-policy','/email-outreach-authorisation','/subscription-policy'];

export function FounderProvider({children}) {
  const token = useSyncExternalStore(subscribeFounderSession, founderToken);
  return <SessionProvider key={token || 'signed-out'}>{children}</SessionProvider>;
}
function SessionProvider({children}) {
  const {pathname}=useLocation();
  const protectedRoute=!publicPaths.includes(pathname)&&!pathname.startsWith('/admin');
  const session=useFounderRead(protectedRoute?'/auth/me?view=founder':null);
  const value={...session.data?.navigation,account:session.data?.user||{},startup:session.data?.navigation?.startup||{},
    session,hydrated:!!session.data,saveStatus:'Saved',
    refreshSession:session.retry};
  return <PrototypeContext.Provider value={value}>{children}</PrototypeContext.Provider>;
}

const forms={'/startup-setup':'/startup?view=founder','/settings':'/settings','/icp-builder':'/icp?view=founder',
  '/icp-review':'/icp?view=founder'};
const companyKeys=["companyName","industry","customIndustry","companySize","country","businessAddress","website","product","problemSolved","customers","geography","portfolioUrl","portfolioLinkName","senderEmail","sendingDomain"];
const accountKeys=['name','designation','mobileNumber','contactEmail'];
const diff=(before,after,keys)=>Object.fromEntries(keys.filter(k=>after[k]!==undefined&&after[k]!==before[k]).map(k=>[k,after[k]]));
function documentChanges(before,after) {
  const remove=before.filter(d=>!after.some(a=>a.id===d.id)).map(d=>({op:'remove',id:d.id}));
  return [...remove,...after.filter(d=>d.dataUrl).map(d=>before.some(old=>old.id===d.id)?
    {op:'replace',id:d.id,document:d}:{op:'add',document:d})];
}
export function FounderForm({children}) {
  const session=usePrototype();
  const {pathname,search}=useLocation();
  const manage=!!session.onboardingComplete && ['/icp-builder','/icp-review'].includes(pathname);
  const selected=new URLSearchParams(search).get('profile');
  const request=useFounderRead(forms[pathname]);
  const profiles=useFounderRead(manage?'/icp/profiles':null);
  const current=useFounderRead(manage?'/subscriptions/current':null);
  const plans=useFounderRead(manage?'/subscriptions/plans':null);
  const [saved,setSaved]=useState(null);
  if(request.loading||request.error) return <RequestState request={request}/>;
  if(manage) for(const r of [profiles,current,plans]) if(r.loading||r.error)return <RequestState request={r}/>;
  const data=saved||request.data||{};
  const items=profiles.data?.items||[];
  const row=manage?(selected==='new'?null:items.find(i=>i.id===selected)||(!selected?items[0]:null)):data.icp;
  const cap=current.data?.active?plans.data?.plans.find(p=>p.code===current.data.subscription?.plan_code)?.max_icps??0:current.data?.trialEligible?1:0;
  const canCreate=items.length<cap;
  const account=data.account||session.account;
  const startup={...session.startup,...data.startup,documents:data.documents||[]};
  const icp=row?{...row,size:row.company_size,painPoints:row.pain_points,targetCompanyTypes:row.target_company_types}:manage?null:session.icp;
  async function saveForm({company={},user={},bookingUrl,preferences={},complete=false}) {
    if(complete) {
      await write('/startup?view=founder','PATCH',{account:user,startup:{...company,setupComplete:true}});
      session.refreshSession();
      return;
    }
    const fields=diff(startup,company,companyKeys);
    if(bookingUrl!==undefined&&bookingUrl!==(data.bookingUrl??session.bookingUrl))fields.bookingUrl=bookingUrl;
    const url=pathname==='/settings'?'/settings':'/startup?view=founder';
    const payload={startup:fields,account:diff(account,user,accountKeys),
      notificationPreferences:diff(data.notificationPreferences||{},preferences,Object.keys(preferences)),
      documentChanges:company.documents?documentChanges(startup.documents,company.documents):[]};
    if (![payload.account,payload.startup,payload.notificationPreferences].some(fields=>Object.keys(fields).length) && !payload.documentChanges.length) return;
    await write(url,'PATCH',payload);
    setSaved(await api(url));
    if ('product' in fields || 'problemSolved' in fields) session.refreshSession();
  }
  async function saveIcp(i) {
    const criteria={name:i.name,industries:i.industries,roles:i.roles,company_size:i.size,
      objective:i.objective,geography:i.geography,pain_points:i.painPoints,target_company_types:i.targetCompanyTypes,exclusions:i.exclusions??row?.exclusions??''};
    if(manage){
      if(!row && (selected!=='new'||!canCreate))throw new Error('Select an existing ICP or check your plan allowance.');
      const result=await write(row?`/icp/profiles/${row.id}`:'/icp/profiles',row?'PUT':'POST',row?{criteria,updated_at:row.updated_at}:criteria);
      return result.icp;
    }
    await write('/icp','PUT',criteria);
    session.refreshSession();
  }
  const value={...session,...data,account,startup,icp,saveForm,saveIcp,manageIcp:manage,icpProfiles:items,icpCapacity:cap,canCreateIcp:canCreate,selectedIcp:selected,
    approveIcp:async()=>{if(manage){if(!row)throw new Error('Select an ICP');await write(`/icp/profiles/${row.id}/approve`,'POST',{updated_at:row.updated_at});return;}await write('/icp/approve','POST',{updated_at:data.icp.updated_at});session.refreshSession()},
    updateBookingUrl:async bookingUrl=>{if (bookingUrl !== session.bookingUrl) await write('/startup?view=founder','PATCH',{startup:{bookingUrl}}); await write('/onboarding/complete','POST',{});session.refreshSession()}};
  return <PrototypeContext.Provider value={value}>{children}</PrototypeContext.Provider>;
}
