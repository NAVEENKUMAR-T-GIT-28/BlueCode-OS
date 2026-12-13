import {useEffect,useRef,useState} from 'react';
import {Check,Clock3,CreditCard,History,Wallet} from 'lucide-react';
import {Button,PageHeader,Pill} from '../components/UI';
import {RequestState,useFounderRead,write} from '../context/FounderContext';
import './PlansPricing.css';
import {periodDays,periodMatches,cancellationMessage} from './subscriptionView.js';

const features=[
 ['max_icps','ICP profiles'],['max_prospects','prospects'],['max_qualified_leads','qualified leads'],
 ['max_dm_searches','decision-maker searches'],['max_initial_emails','initial emails'],
 ['max_first_follow_ups','first follow-ups'],['max_second_follow_ups','second follow-ups'],['max_emails','total emails']
];
const usageLabels={prospects:'Prospects',qualified:'Qualified leads',dm:'Decision-maker searches',initial:'Initial emails',first:'First follow-ups',second:'Second follow-ups',reply:'Manual replies (shared email allowance)',emails:'Total emails'};
const dateTime=value=>value?new Date(value).toLocaleString():'Unavailable';
const date=value=>value?new Date(value).toLocaleDateString():'Unavailable';

export default function PlansPricing(){
 const [page,setPage]=useState(1);
 const catalog=useFounderRead('/subscriptions/plans'),current=useFounderRead('/subscriptions/current'),history=useFounderRead(`/subscriptions/history?page=${page}`),usage=useFounderRead('/subscriptions/usage');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState(null);
 const actionLock=useRef(false);
 const [notice,setNotice]=useState('');
 const end=current.data?.active?current.data.subscription?.ends_at:null;
 useEffect(()=>{if(!end)return;const delay=Date.parse(end)-Date.now();if(!Number.isFinite(delay))return;const timer=setTimeout(()=>{current.retry();usage.retry();history.retry();},Math.min(Math.max(delay+100,1000),2147483647));return ()=>clearTimeout(timer);},[end]);
 async function act(path){if(actionLock.current)return;actionLock.current=true;setBusy(true);setError('');setNotice('');try{await write(path,'POST',{});setNotice('Subscription updated.');setPage(1);}catch(e){setError(e.message);}finally{current.retry();history.retry();usage.retry();actionLock.current=false;setBusy(false);}}
 for(const request of [catalog,current])if(request.loading||request.error)return <div className="plans-page"><RequestState request={request}/></div>;
 const state=current.data,subscription=state.subscription;
 const days=state.active?periodDays(subscription?.ends_at):null;
 const activePlan=plan=>state.active&&subscription?.plan_code===plan.code;
 return <div className="plans-page">
  <PageHeader eyebrow="SUBSCRIPTION" title="Plans and Pricing" description="Review your workspace plan, allowances and current period usage."/>
  <section className="panel pricing-current-panel">
   <div className="panel-heading"><div><span className="eyebrow">WORKSPACE SUBSCRIPTION</span><h2>{state.active?`Current plan · ${subscription.plan_code}`:'No active subscription'}</h2><p>{subscription?`Period ends ${dateTime(subscription.ends_at)}`:'Choose an available plan to activate workspace allowances.'}</p></div><Pill tone={state.active?'high':'neutral'}>{state.active?subscription.status:subscription?.status??'Inactive'}</Pill></div>
   {state.active&&<p className="pricing-period-detail">{days===null?'Remaining time unavailable':`${days} day${days===1?'':'s'} remaining`} · Started {dateTime(subscription.started_at)}</p>}
   {state.active&&subscription.cancel_at_period_end?<p role="status">Cancellation scheduled for {dateTime(subscription.ends_at)}.</p>:state.active&&<Button variant="secondary" disabled={busy} onClick={()=>{if(window.confirm(cancellationMessage(subscription)))act('/subscriptions/cancel');}}>{subscription.plan_code==='trial'?'Cancel trial':'Cancel at period end'}</Button>}
   {!state.active&&<p className="pricing-period-detail">Historical workspace data remains available. New metered operations require an active subscription.</p>}
   <Button variant="secondary" disabled={busy} onClick={()=>{current.retry();usage.retry();history.retry();}}>Refresh subscription</Button>
  </section>
  {notice&&<p role="status">{notice}</p>}
  {error&&<div className="pricing-alert" role="alert"><strong>Subscription action failed</strong><span>{error}</span></div>}
  <section className="subscription-section">
   <div className="pricing-section-heading"><div><span className="eyebrow">AVAILABLE OPTIONS</span><h2>Plans for your workspace</h2></div><span>Prices and limits come from the current catalog. Unused allowances do not carry forward. Paid checkout is not available yet.</span></div>
   <div className="subscription-grid pricing-two-column">
    {catalog.data.plans.map(plan=>{
     const isActive=activePlan(plan);
     return <article className={`subscription-card pricing-plan-card${isActive?' subscription-growth':''}`} key={plan.code}>
      <div className="subscription-heading"><h3>{plan.name}</h3>{plan.code==='trial'&&<span className="subscription-trial">Free trial</span>}{isActive&&<Pill tone="high">{plan.code==='trial'?'Trial activated':'Current plan'}</Pill>}</div>
      <div className="subscription-price">₹{Number(plan.price_inr).toLocaleString('en-IN')}</div>
      <p className="subscription-period">{plan.duration_days?`${plan.duration_days} days`:'per month'}</p>
      <ul className="pricing-feature-list">{features.map(([key,label])=><li key={key}><Check size={15}/><span><strong>{plan[key]}</strong> {label}</span></li>)}</ul>
      {isActive?<div className="subscription-total">Active until {date(subscription.ends_at)}</div>:
       plan.code==='trial'&&!state.trialEligible?<div className="pricing-unavailable"><Clock3 size={15}/> Trial unavailable</div>:
       <Button disabled={busy} onClick={()=>plan.code==='trial'?act('/subscriptions/claim-trial'):setSelected(plan.code)}>{plan.code==='trial'?'Claim free trial':`Select ${plan.name}`}</Button>}
     </article>;
    })}
   </div>
   {selected&&<div className="pricing-alert is-info" role="status"><CreditCard size={17}/><span>{selected} selected. PayU checkout is not available yet; no payment or plan change has occurred.</span></div>}
  </section>
  <section className="panel pricing-usage-panel">
   <div className="panel-heading"><div><span className="eyebrow">CURRENT BILLING PERIOD</span><h2>Workspace usage</h2><p>Reserved and consumed allowances are shown separately.</p></div><Wallet size={20} aria-hidden="true"/></div>
   {usage.loading||usage.error?<RequestState request={usage}/>:state.active&&periodMatches(subscription,usage.data)?
    <div className="pricing-usage-grid">{usage.data.categories.map(category=><article className="pricing-usage-card" key={category.category}><div><strong>{usageLabels[category.category]??category.category}</strong><span>{category.remaining} remaining</span></div><p><b>{category.consumed}</b> of {category.limit} used{category.reserved>0?` · ${category.reserved} reserved`:''}</p><progress max={Math.max(1,category.limit)} value={Math.min(category.limit,category.consumed+category.reserved)} aria-label={`${usageLabels[category.category]??category.category} used`}/></article>)}</div>
    :<div className="pricing-empty">{state.active?'Usage is unavailable for the displayed period. Refresh subscription to retry.':'No active allowance is available for this period.'}</div>}
  </section>
  <section className="panel pricing-history-panel">
   <div className="panel-heading"><div><span className="eyebrow">ACCOUNT HISTORY</span><h2>Subscription history</h2></div><History size={20} aria-hidden="true"/></div>
   {history.loading||history.error?<RequestState request={history}/>:history.data.items.length?<div className="pricing-history-list">{history.data.items.map(item=><article key={item.id}><span className="pricing-history-icon"><CreditCard size={17}/></span><div><strong>{item.plan_code}</strong><small>{date(item.started_at)} – {date(item.ends_at)}</small>{item.cancel_at_period_end&&<small>Cancellation requested · effective at period end</small>}</div><Pill tone={['active','trialing'].includes(item.status)?'high':'neutral'}>{item.status}</Pill></article>)}</div>:<div className="pricing-empty">No subscription history on this page.</div>}
   <div className="pricing-history-controls"><Button variant="secondary" disabled={page===1||history.loading||busy} onClick={()=>setPage(p=>p-1)}>Previous</Button><span>Page {page}</span><Button variant="secondary" disabled={!history.data?.hasMore||history.loading||busy} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
  </section>
 </div>;
}
