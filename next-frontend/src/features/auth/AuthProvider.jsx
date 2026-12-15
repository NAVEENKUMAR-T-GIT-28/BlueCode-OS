'use client';
import {createContext,useContext,useEffect,useMemo,useSyncExternalStore} from 'react';
import {SessionQueryProvider} from '../../shared/query/SessionQueryProvider.jsx';
import {createAuthLifecycle} from './session-lifecycle.js';
import {restrictedCapabilities,restrictedBrowserOptions,liveBrowserOptions,browserMode} from '../../config/restricted-browser.js';
import {fixtureBrowserOptions} from '../../config/fixture-browser.js';
import {session} from '../../shared/api/session.js';
const Context=createContext(null);
const passiveSnapshot=Object.freeze({passive:true,loading:false,data:undefined,error:null});
const disabled=async()=>{throw Error('Live API access is disabled');};
const passiveValue=Object.freeze({...passiveSnapshot,refresh:disabled,login:disabled,register:disabled,logout:async()=>session.clear()});
const passiveController=createAuthLifecycle();
let browserController;
export function AuthProvider({children,controller=passiveController}) {
  const mode=browserMode({restricted:process.env.NEXT_PUBLIC_BLUECODE_RESTRICTED,
    fixture:process.env.NEXT_PUBLIC_BLUECODE_FIXTURE,live:process.env.NEXT_PUBLIC_BLUECODE_LIVE,development:process.env.NODE_ENV==='development'});
  if(mode!=='passive' && typeof window!=='undefined' && controller===passiveController){
    const options=mode==='restricted-local'?restrictedBrowserOptions:mode==='live'?liveBrowserOptions:fixtureBrowserOptions;
    browserController??=createAuthLifecycle(options(window.location.origin,window.fetch.bind(window)));
    controller=browserController;
  }
  const state=useSyncExternalStore(controller.subscribe,controller.snapshot,()=>passiveSnapshot);
  useEffect(()=>{
    if(!controller.snapshot().passive) controller.restore().catch(()=>{});
  },[controller]);
  const fullValue=useMemo(()=>state.passive?passiveValue:{...state,read:(path,options)=>{if(controller.snapshot().data!==state.data)return Promise.reject(Error("Session changed"));return controller.read(path,options);},cancelSubscription:displayed=>controller.cancelSubscription(displayed,state.data),settingsAction:(base,payload)=>controller.settingsAction(base,payload,state.data),followupAction:(action,row,stage,body)=>controller.followupAction(action,row,stage,body,state.data),outreachAction:(action,record,revision,input)=>controller.outreachAction(action,record,revision,input,state.data),discoveryAction:(action,row,input)=>controller.discoveryAction(action,row,input,state.data),icpAction:(action,manage,row,criteria)=>controller.icpAction(action,manage,row,criteria,state.data),trialAction:action=>controller.trialAction(action,state.data),finishOnboarding:link=>controller.finishOnboarding(link,state.data),updateStartup:form=>controller.updateStartup(form,state.data),isCurrent:()=>controller.snapshot().data===state.data,refresh:controller.restore,login:controller.login,register:controller.register,logout:controller.logout},[state,controller]);
  const value=useMemo(()=>controller.mode==='restricted-local'?restrictedCapabilities(fullValue):fullValue,[controller,fullValue]);
  return <Context.Provider value={value}>{mode==='restricted-local' && <div role="status">Restricted local workspace · Synthetic data · Business changes disabled</div>}{process.env.NEXT_PUBLIC_BLUECODE_FIXTURE==='1' && <div role="status">Synthetic API fixture — no real data or delivery</div>}<SessionQueryProvider auth={value}>{children}</SessionQueryProvider></Context.Provider>;
}
export function useAuth(){return useContext(Context)??passiveValue;}
