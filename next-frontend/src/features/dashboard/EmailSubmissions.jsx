import Link from 'next/link';
import {Mail, ArrowRight, CheckCircle2, XCircle, HelpCircle, Clock3, Info} from 'lucide-react';
import {display,dashboardUsage} from './dashboardView.js';
import './EmailSubmissions.css';

const statuses = [
  ['accepted', 'Accepted by Gmail', CheckCircle2], ['failed', 'Failed', XCircle],
  ['uncertain', 'Uncertain', HelpCircle], ['pending', 'Pending', Clock3]
];
const categories = [['initial','Initial outreach'], ['first','Follow-up 1'], ['second','Follow-up 2']];

function Allowance({usage, category, label, total = false}) {
  const row = dashboardUsage(usage, category);
  const {remaining, limit} = row ?? {};
  const percent = row && limit > 0 ? remaining / limit * 100 : null;
  return <div className={total ? 'es-total' : 'es-quota'}>
    <div className="es-quota-heading"><span>{label}</span>{total && percent !== null && <span>{Math.round(percent)}% available</span>}</div>
    <div className="es-quota-value"><strong>{display(remaining)}</strong><span>/ {display(limit)}{total ? ' emails' : ' remaining'}</span></div>
    {percent !== null ? <div className="es-track" role="progressbar" aria-label={`${label} remaining allowance`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:`${percent}%`}}/></div> : <small>Allowance progress unavailable</small>}
  </div>;
}

export default function EmailSubmissions({messages, usage}) {
  return <section className="panel email-submissions" aria-labelledby="email-submissions-title">
    <div className="es-header"><div className="es-heading"><span className="es-mail-icon"><Mail size={22} aria-hidden="true"/></span><div><h2 id="email-submissions-title">Email submissions</h2><p>Submission activity and email allowance</p></div></div><Link className="es-review" href="/outreach">Review conversations <ArrowRight size={16} aria-hidden="true"/></Link></div>
    <dl className="es-status-grid">{statuses.map(([key,label,Icon]) => <div className={`es-status es-${key}`} key={key}><dt><Icon size={19} aria-hidden="true"/><span>{label}</span></dt><dd>{display(messages?.[key])}</dd></div>)}</dl>
    <div className="es-allowance"><div className="es-allowance-heading"><h3>Email allowance</h3><span>Current subscription period</span></div>
      <Allowance usage={usage} category="emails" label="Total remaining" total/>
      <div className="es-quota-grid">{categories.map(([key,label]) => <Allowance key={key} usage={usage} category={key} label={label}/>)}</div>
    </div>
    <p className="es-note"><Info size={16} aria-hidden="true"/><span>Gmail acceptance does not confirm inbox delivery. Pixel loads and link requests can be automated.</span></p>
  </section>;
}
