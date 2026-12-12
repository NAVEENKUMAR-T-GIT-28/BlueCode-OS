import {useState} from 'react';
import {Check,Clock3,CreditCard,History,Wallet} from 'lucide-react';
import {Button,PageHeader,Pill} from '../components/UI';
import {RequestState,useFounderRead,write} from '../context/FounderContext';
import './PlansPricing.css';

const features=[
 ['max_icps','ICP profiles'],['max_prospects','prospects'],['max_qualified_leads','qualified leads'],
 ['max_dm_searches','decision-maker searches'],['max_initial_emails','initial emails'],
 ['max_first_follow_ups','first follow-ups'],['max_second_follow_ups','second follow-ups'],['max_emails','total emails']
];
const usageLabels={prospects:'Prospects',qualified:'Qualified leads',dm:'Decision-maker searches',initial:'Initial emails',first:'First follow-ups',second:'Second follow-ups',emails:'Total emails'};
const dateTime=value=>value?new Date(value).toLocaleString():'Unavailable';
const date=value=>value?new Date(value).toLocaleDateString():'Unavailable';

export default function PlansPricing(){
 const catalog=useFounderRead('/subscriptions/plans'),current=useFounderRead('/subscriptions/current'),history=useFounderRead('/subscriptions/history'),usage=useFounderRead('/subscriptions/usage');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState(null);
 async function act(path){setBusy(true);setError('');try{await write(path,'POST',{});current.retry();history.retry();usage.retry();}catch(e){setError(e.message);}finally{setBusy(false);}}
 for(const request of [catalog,current,history])if(request.loading||request.error)return <div className="plans-page"><RequestState request={request}/></div>;
 const state=current.data,subscription=state.subscription;
 const activePlan=plan=>state.active&&subscription?.plan_code===plan.code;
 return <div className="plans-page">
  <PageHeader eyebrow="SUBSCRIPTION" title="Plans and Pricing" description="Review your workspace plan, allowances and current period usage."/>
  <section className="panel pricing-current-panel">
   <div className="panel-heading"><div><span className="eyebrow">WORKSPACE SUBSCRIPTION</span><h2>{state.active?`Current plan · ${subscription.plan_code}`:'No active subscription'}</h2><p>{subscription?`Period ends ${dateTime(subscription.ends_at)}`:'Choose an available plan to activate workspace allowances.'}</p></div><Pill tone={state.active?'high':'neutral'}>{state.active?subscription.status:'Inactive'}</Pill></div>
   {state.active&&subscription.plan_code==='trial'&&<Button variant="secondary" disabled={busy} onClick={()=>{if(window.confirm('Cancel your trial permanently?'))act('/subscriptions/cancel');}}>Cancel trial</Button>}
  </section>
  {error&&<div className="pricing-alert" role="alert"><strong>Subscription action failed</strong><span>{error}</span></div>}
  <section className="subscription-section">
   <div className="pricing-section-heading"><div><span className="eyebrow">AVAILABLE OPTIONS</span><h2>Plans for your workspace</h2></div><span>Prices and limits come from the current catalog.</span></div>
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
   {usage.loading||usage.error?<RequestState request={usage}/>:usage.data.active?
    <div className="pricing-usage-grid">{usage.data.categories.map(category=><article className="pricing-usage-card" key={category.category}><div><strong>{usageLabels[category.category]??category.category}</strong><span>{category.remaining} remaining</span></div><p><b>{category.consumed}</b> of {category.limit} used{category.reserved>0?` · ${category.reserved} reserved`:''}</p><progress max={Math.max(1,category.limit)} value={Math.min(category.limit,category.consumed+category.reserved)} aria-label={`${usageLabels[category.category]??category.category} used`}/></article>)}</div>
    :<div className="pricing-empty">No active allowance is available for this period.</div>}
  </section>
  <section className="panel pricing-history-panel">
   <div className="panel-heading"><div><span className="eyebrow">ACCOUNT HISTORY</span><h2>Subscription history</h2></div><History size={20} aria-hidden="true"/></div>
   {history.data.items.length?<div className="pricing-history-list">{history.data.items.map(item=><article key={item.id}><span className="pricing-history-icon"><CreditCard size={17}/></span><div><strong>{item.plan_code}</strong><small>{date(item.started_at)} – {date(item.ends_at)}</small></div><Pill tone={item.status==='active'?'high':'neutral'}>{item.status}</Pill></article>)}</div>:<div className="pricing-empty">No subscription history yet.</div>}
  </section>
 </div>;
}
