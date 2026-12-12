import {useState} from 'react';
import {Link} from 'react-router-dom';
import {useFounderRead,RequestState,write} from '../context/FounderContext';
import {usePrototype} from '../context/PrototypeContext';
import {PageHeader} from '../components/UI';
export default function OnboardingHome({plans=false,unavailable}){
 const state=usePrototype();const request=useFounderRead('/subscriptions/current');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [dismissed,setDismissed]=useState(false);
 if(request.loading||request.error)return <RequestState request={request}/>;
 const sub=request.data?.subscription;const offer=request.data?.trialEligible&&!unavailable&&!dismissed&&!request.data?.trialOfferDismissed;
 async function act(path){setBusy(true);setError('');try{await write(path,'POST',{});setDismissed(true);request.retry();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div><PageHeader eyebrow="FOUNDER WORKSPACE" title={plans?'Plans & Billing':unavailable||`Welcome, ${state.account?.name||'Founder'}`} description="Your workspace is ready for the next step."/><section className="panel"><h2>{request.data?.active?'Subscription: '+sub.plan_code:'No active subscription'}</h2><p>{request.data?.active?'Business workflows are being implemented. No provider operations are enabled yet.':request.data?.trialEligible?'Claim your free 15-day trial to prepare for discovery and outreach.':'Visit Plans & Billing to review subscription options.'}</p>{offer&&<><button className="button button-primary" disabled={busy} onClick={()=>act('/subscriptions/claim-trial')}>Claim free trial</button>{!plans&&<button className="button button-secondary" disabled={busy} onClick={()=>act('/onboarding/dismiss-trial')}>Not now</button>}</>}{error&&<p role="alert">{error}</p>}<p><Link to="/plans-pricing">Plans & Billing</Link> · <Link to="/icp-builder">Edit ICP</Link> · <Link to="/settings">Settings</Link></p></section></div>;
}
