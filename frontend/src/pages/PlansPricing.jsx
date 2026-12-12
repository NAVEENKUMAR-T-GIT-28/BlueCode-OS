import {useFounderRead,RequestState} from "../context/FounderContext";
import {usePrototype} from "../context/PrototypeContext";
import {useState} from "react";
import {CreditCard,CheckCircle2} from "lucide-react";
import {PageHeader} from "../components/UI";
import {SUBSCRIPTION_PLANS} from "../data/plans";
const duration = plan => plan.durationDays ?? plan.trialDays;
const mockPlans=Object.values(SUBSCRIPTION_PLANS);
export default function PlansPricing(){
 const state=usePrototype();
 const request=useFounderRead("/plans");
 const plans=request.data?.plans??mockPlans;
 const selectedPlan=request.data?.selectedPlan??state.selectedPlan;
 const [checkoutPlan,setCheckoutPlan]=useState(null);
 if(request.loading||request.error)return <RequestState request={request}/>;
 const choosePlan=setCheckoutPlan;
 return <div><PageHeader eyebrow="SUBSCRIPTION" title="Plans and Pricing" description="Explore the 15-day free trial and monthly subscription packages."/>
      <section className="panel settings-panel subscription-section">
        <div className="settings-section-title"><div className="section-icon"><CreditCard size={20}/></div><div><h2>Subscription packages</h2><p>Choose a free trial or monthly allowance that fits your sales workflow.</p></div></div>
        <div className="subscription-grid pricing-two-column">{plans.map(p => <article className={`subscription-card ${p.name === 'Growth' ? 'subscription-growth' : ''}`} key={p.code}>
          <div className="subscription-heading"><h3>{p.name}</h3>{p.code === 'trial' && <span className="subscription-trial">Growth allowances</span>}</div>
          <div className="subscription-price">₹{p.priceInr.toLocaleString('en-IN')}</div><p className="subscription-period">{duration(p) != null ? `for ${duration(p)} days` : "per month + GST"}</p>
          <ul>{[[p.prospects,'prospects'],[p.qualifiedLeads,'qualified leads'],[p.decisionMakers,'decision-makers'],[p.initialEmails,'initial emails'],[p.requiredApprovals,'founder sample approvals'],[p.firstFollowUps,'first follow-ups'],[p.secondFollowUps,'second follow-ups']].filter(([count])=>count!=null).map(([count,label]) => <li key={label}><CheckCircle2 size={16}/><span>{count} {label}</span></li>)}</ul>
          <div className="subscription-total">{p.initialEmails + p.firstFollowUps + p.secondFollowUps} total campaign emails</div>
          <button type="button" className="button button-primary" style={{opacity:1,cursor:"pointer"}} disabled={String(selectedPlan).toLowerCase()===p.code} onClick={() => choosePlan(p)}>{String(selectedPlan).toLowerCase()===p.code ? "Current plan" : p.code === "trial" ? "Activate free trial" : "Activate " + p.name}</button>
        </article>)}</div>
        {checkoutPlan && <section className="payu-review" aria-label="PayU checkout preview">
          <div className="payu-review-heading"><div><h3>{checkoutPlan.priceInr === 0 ? checkoutPlan.name + " activation preview" : "PayU checkout · " + checkoutPlan.name}</h3><p>{duration(checkoutPlan) != null ? `${duration(checkoutPlan)} days` : "Monthly subscription · INR"}</p></div><button type="button" className="button button-secondary" onClick={() => setCheckoutPlan(null)}>Close</button></div>
          <dl><div><dt>Subscription</dt><dd>₹{checkoutPlan.priceInr.toLocaleString('en-IN')}</dd></div><div><dt>GST (18%)</dt><dd>₹{(checkoutPlan.priceInr * .18).toLocaleString('en-IN')}</dd></div><div className="payu-total"><dt>Total payable</dt><dd>₹{(checkoutPlan.priceInr * 1.18).toLocaleString('en-IN',{maximumFractionDigits:2})}</dd></div></dl>
          <p>Checkout preview only. No payment will be collected and your current plan will not change. Merchant verification and subscription activation are pending.</p>
          <button type="button" className="button button-primary" disabled>{checkoutPlan.priceInr === 0 ? "Activation — backend pending" : "Pay with PayU — unavailable"}</button>
        </section>}
        <p className="subscription-note">Allowances reset at the start of each billing cycle. Unused allowances expire without rollover. The Growth trial includes Growth allowances. AI credit limits and paid checkout are pending activation.</p>
      </section>
</div>;
}
