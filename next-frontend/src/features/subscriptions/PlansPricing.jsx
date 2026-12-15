"use client";
import { StateMessage } from "../../shared/components/ui/AsyncStates.jsx";
import {useEffect,useRef,useState} from 'react';
import {Check,Clock3,CreditCard,History,Wallet,Crown,Building2,Target,Users,Mail,Reply} from 'lucide-react';
import {Button,PageHeader,Pill} from '../../shared/components/ui/UI.jsx';
import {useAuth} from '../auth/AuthProvider.jsx';
import {useFounderRead as useRead} from '../../shared/hooks/useFounderRead.js';
import {liveApiEnabled} from '../../config/passive.js';
function useFounderRead(path){const q=useRead(path);const enabled=q.enabled===true||liveApiEnabled;return {data:q.data,error:q.error,enabled,loading:enabled&&q.isPending,retry:async()=>{if(!enabled)return false;try{const result=await q.refetch();return !result?.error;}catch{return false;}}};}
function RequestState({request}){return (request.loading?<UsageSkeleton/>:<StateMessage kind="unavailable" title="Subscription unavailable" action={<button disabled={!request.enabled} onClick={request.retry}>Retry</button>}/>);}
import './PlansPricing.css';
import {cancellable} from './cancellation.mjs';
import PricingSkeleton,{UsageSkeleton,HistorySkeleton} from './PricingSkeleton.jsx';
import {periodDays,periodMatches,cancellationMessage,allowance,planValue,planPrice,formatDate,visiblePlans} from './subscriptionView.js';

const features=[
 ['max_users','users'],['max_icps','ICP profiles'],['max_prospects','prospects'],['max_qualified_leads','qualified leads'],
 ['max_dm_searches','decision-maker searches'],['max_initial_emails','initial emails'],
 ['max_first_follow_ups','first follow-ups'],['max_second_follow_ups','second follow-ups'],['max_emails','total emails']
];
const dateTime=value=>formatDate(value,true);
const date=value=>formatDate(value);
const usageGroups=[['prospects','Prospect discovery',Building2],['qualified','Qualified prospects',Target],['dm','Decision-maker searches',Users]];
function Allowance({usage,category,label,icon:Icon}){
 const row=allowance(usage,category);
 return <article className="pricing-allowance"><div className="pricing-allowance-title">{Icon&&<span className="pricing-icon"><Icon size={19} aria-hidden="true"/></span>}<h3>{label}</h3></div>{row?<><div className="pricing-balance"><strong>{row.remaining.toLocaleString('en-IN')}</strong> / {row.limit.toLocaleString('en-IN')} <small>remaining</small></div>{row.limit>0&&<div className="pricing-track" role="img" aria-label={`${label}: ${row.consumed} consumed, ${row.reserved} reserved, ${row.remaining} remaining`}><span style={{width:`${row.consumed/row.limit*100}%`}}/><span className="pricing-reserved" style={{width:`${row.reserved/row.limit*100}%`}}/></div>}<p>{row.consumed} consumed · {row.reserved} reserved</p></>:<p>Unavailable</p>}</article>;
}

export default function PlansPricing(){
 const auth=useAuth();
 const [page,setPage]=useState(1);
 const catalog=useFounderRead('/subscriptions/plans'),current=useFounderRead('/subscriptions/current'),history=useFounderRead(`/subscriptions/history?page=${page}`),usage=useFounderRead('/subscriptions/usage');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState(null);
 const actionLock=useRef(false);
 const [notice,setNotice]=useState('');
 const end=current.data?.active?current.data.subscription?.ends_at:null;
 useEffect(()=>{if(!end)return;const delay=Date.parse(end)-Date.now();if(!Number.isFinite(delay))return;const timer=setTimeout(()=>{current.retry();usage.retry();history.retry();},Math.min(Math.max(delay+100,1000),2147483647));return ()=>clearTimeout(timer);},[end]);
 async function act(path){if(actionLock.current)return;if(path==='/subscriptions/cancel'){if(typeof auth.cancelSubscription!=='function'||!cancellable(current.data))return;}else if(path!=='/subscriptions/claim-trial'||typeof auth.trialAction!=='function'||actionLock.current)return;actionLock.current=true;setBusy(true);setError('');setNotice('');try{if(path==='/subscriptions/cancel')await auth.cancelSubscription(current.data);else await auth.trialAction('claim');setPage(1);const refreshed=await Promise.all([current.retry(),history.retry(),usage.retry()]);setNotice(refreshed.every(Boolean)?'Subscription updated.':'Subscription updated. Refresh to confirm current allowances.');}catch(e){setError(e.message);}finally{actionLock.current=false;setBusy(false);}}
 if(catalog.loading||current.loading)return <PricingSkeleton count={catalog.data&&current.data?visiblePlans(catalog.data.plans??[],current.data).length:3}/>;
 for(const request of [catalog,current])if(request.error||!request.data)return <div className="plans-page"><RequestState request={request}/></div>;
 const state=current.data,subscription=state.subscription;
 const plans=Array.isArray(catalog.data.plans)?catalog.data.plans.filter(p=>p&&typeof p.code==='string'):[];
 const planName=code=>plans.find(p=>p.code===code)?.name??code??"Unavailable";
 const currentPlan=plans.find(p=>p.code===subscription?.plan_code);
 const days=state.active?periodDays(subscription?.ends_at):null;
 const activePlan=plan=>state.active===true&&subscription?.plan_code===plan.code;
 const offered=visiblePlans(plans,state);
 return <div className="plans-page">
  <PageHeader eyebrow="SUBSCRIPTION" title="Plans and Pricing" description="Review your workspace plan, allowances and current period usage."/>
  <section className="panel pricing-current-panel">
   <div className="panel-heading"><div><span className="pricing-icon"><Crown size={22} aria-hidden="true"/></span><span className="eyebrow">CURRENT SUBSCRIPTION</span><h2>{state.active&&subscription?planName(subscription.plan_code):'No active subscription'}</h2><p>{subscription?`Period ends ${dateTime(subscription.ends_at)}`:'Choose an available plan to activate workspace allowances.'}</p></div><Pill tone={state.active?'high':'neutral'}>{state.active&&subscription?subscription.status==='trialing'?'Active trial':subscription.status:subscription?.status??'Inactive'}</Pill></div>
   {state.active&&subscription&&<div className="pricing-current-facts"><div><small>Started on</small><strong>{date(subscription.started_at)}</strong></div><div><small>Expires on</small><strong>{date(subscription.ends_at)}</strong></div><div><small>Catalog price</small><strong>{planPrice(currentPlan?.price_inr)}</strong></div></div>}
   {state.active&&subscription&&<p className="pricing-period-detail">{days===null?'Remaining time unavailable':`${days} day${days===1?'':'s'} remaining`} · Started {dateTime(subscription.started_at)}</p>}
   {state.active&&subscription?.cancel_at_period_end?<p role="status">Cancellation scheduled for {dateTime(subscription.ends_at)}.</p>:state.active&&subscription&&<Button variant="secondary" disabled={busy||typeof auth.cancelSubscription!=='function'||!cancellable(state)} onClick={()=>{if(window.confirm(cancellationMessage(subscription)))act('/subscriptions/cancel');}}>{subscription.plan_code==='trial'?'Cancel trial':'Cancel at period end'}</Button>}
   {!state.active&&<p className="pricing-period-detail">Historical workspace data remains available. New metered operations require an active subscription.</p>}
   <Button variant="secondary" disabled={!current.enabled||busy} onClick={()=>{current.retry();usage.retry();history.retry();}}>Refresh subscription</Button>
   <a className="pricing-explore" href="#available-plans">Explore available plans ↓</a>
  </section>
  {notice&&<p role="status">{notice}</p>}
  {error&&<div className="pricing-alert" role="alert"><strong>Subscription action failed</strong><span>{error}</span></div>}
  <section className="panel pricing-usage-panel">
   <div className="panel-heading"><div><span className="eyebrow">CURRENT BILLING PERIOD</span><h2>Workspace usage</h2><p>Reserved and consumed allowances are shown separately.</p></div><Wallet size={20} aria-hidden="true"/></div>
   {usage.loading?<UsageSkeleton/>:usage.error||!usage.data?<RequestState request={usage}/>:state.active&&periodMatches(subscription,usage.data)?
    <div className="pricing-usage-stack"><p className="pricing-period-detail">{date(usage.data.periodStart)} – {date(usage.data.periodEnd)}</p><div className="pricing-usage-grid">{usageGroups.map(([category,label,Icon])=><Allowance key={category} usage={usage.data} category={category} label={label} icon={Icon}/>)}</div><div className="pricing-email-group"><Allowance usage={usage.data} category="emails" label="Outreach email allowance" icon={Mail}/><div className="pricing-usage-grid">{[['initial','Initial outreach'],['first','First follow-up'],['second','Second follow-up']].map(([category,label])=><Allowance key={category} usage={usage.data} category={category} label={label}/>)}</div></div><Allowance usage={usage.data} category="reply" label="Reply email allowance" icon={Reply}/><p className="pricing-period-detail">Reply usage is reported separately. Email totals and subcategories are not additive.</p></div>
    :<div className="pricing-empty">{state.active?'Usage is unavailable for the displayed period. Refresh subscription to retry.':'No active allowance is available for this period.'}</div>}
  </section>
  <section className="subscription-section" id="available-plans">
   <div className="pricing-section-heading"><div><span className="eyebrow">AVAILABLE OPTIONS</span><h2>Plans for your workspace</h2></div><span>Prices and limits come from the current catalog. Paid checkout is not available yet.</span></div>
   <div className={`subscription-grid pricing-plan-grid${offered.length===4?' pricing-four':''}`}>
    {offered.map(plan=>{
     const isActive=activePlan(plan);
     return <article className={`subscription-card pricing-plan-card${isActive?' pricing-current-card':''}`} key={plan.code}>
      <div className="subscription-heading"><h3>{plan.name}</h3>{plan.code==='trial'&&<span className="subscription-trial">Free trial</span>}{isActive&&<Pill tone="high">Current plan</Pill>}</div>
      <div className="subscription-price">{planPrice(plan.price_inr)}</div>
      <p className="subscription-period">{Number.isSafeInteger(plan.duration_days)&&plan.duration_days>0?`${plan.duration_days} days`:'Billing interval not specified'}</p>
      <ul className="pricing-feature-list">{features.map(([key,label])=><li key={key}><Check size={15}/><span><strong>{planValue(plan[key])}</strong> {label}</span></li>)}</ul>
      {isActive?<div className="subscription-total">Active until {date(subscription.ends_at)}</div>:
       plan.code==='trial'&&(state.trialEligible!==true||state.trialOfferDismissed===true)?<div className="pricing-unavailable"><Clock3 size={15}/> Trial unavailable</div>:
       <Button disabled={plan.code!=='trial'||typeof auth.trialAction!=='function'||busy} onClick={()=>plan.code==='trial'?act('/subscriptions/claim-trial'):setSelected(plan.code)}>{plan.code==='trial'?'Claim free trial':`Select ${plan.name}`}</Button>}
     </article>;
    })}
   </div>
   {selected&&<div className="pricing-alert is-info" role="status"><CreditCard size={17}/><span>{selected} selected. PayU checkout is not available yet; no payment or plan change has occurred.</span></div>}
   <details className="pricing-comparison"><summary>Compare all plan allowances</summary><div className="pricing-table-scroll" tabIndex={0} role="region" aria-label="Plan comparison"><table><caption>Included allowances for each available plan</caption><colgroup><col className="pricing-feature-column"/>{offered.map(p=><col key={p.code}/>)}</colgroup><thead><tr><th scope="col">Feature</th>{offered.map(p=><th scope="col" key={p.code} className={activePlan(p)?'pricing-current-column':undefined}>{p.name}{activePlan(p)&&<small>Current plan</small>}</th>)}</tr></thead><tbody><tr><th scope="row">Price</th>{offered.map(p=><td className={activePlan(p)?'pricing-current-column':undefined} key={p.code}>{planPrice(p.price_inr)}</td>)}</tr></tbody>{[["Workspace",features.slice(0,2)],["Discovery and qualification",features.slice(2,5)],["Email outreach",features.slice(5)]].map(([group,rows])=><tbody key={group}><tr className="pricing-comparison-group"><th scope="rowgroup" colSpan={offered.length+1}>{group}</th></tr>{rows.map(([key,label])=><tr key={key}><th scope="row">{label.charAt(0).toUpperCase()+label.slice(1)}</th>{offered.map(p=><td className={activePlan(p)?'pricing-current-column':undefined} key={p.code}>{planValue(p[key])}</td>)}</tr>)}</tbody> )}</table></div></details>
  </section>
  <section className="panel pricing-history-panel">
   <div className="panel-heading"><div><span className="eyebrow">ACCOUNT HISTORY</span><h2>Subscription history</h2></div><History size={20} aria-hidden="true"/></div>
   {history.loading?<HistorySkeleton/>:history.error||!history.data?<RequestState request={history}/>:Array.isArray(history.data.items)&&history.data.items.length?<div className="pricing-history-list">{history.data.items.map(item=><article key={item.id}><span className="pricing-history-icon"><CreditCard size={17}/></span><div><strong>{planName(item.plan_code)}</strong><small>{date(item.started_at)} – {date(item.ends_at)}</small>{item.cancel_at_period_end&&<small>Cancellation requested · effective at period end</small>}</div><Pill tone={['active','trialing'].includes(item.status)?'high':'neutral'}>{item.status}</Pill></article>)}</div>:<StateMessage title="No subscription history on this page"/>}
   <div className="pricing-history-controls"><Button variant="secondary" disabled={page===1||history.loading||busy} onClick={()=>setPage(p=>p-1)}>Previous</Button><span>Page {page}</span><Button variant="secondary" disabled={history.data?.hasMore!==true||history.loading||!!history.error||busy} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
  </section>
 </div>;
}
