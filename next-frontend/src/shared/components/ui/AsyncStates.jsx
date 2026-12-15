import { Inbox, AlertCircle } from "lucide-react";
import "./AsyncStates.css";
export function LoadingState({label="Loading workspace", variant="page"}) {
 const count=variant==="compact"?2:variant==="dashboard"?4:3;
 return <section className={`bc-async bc-async-${variant}`} role="status" aria-label={label} aria-busy="true"><span className="bc-async-label">{label}…</span><div aria-hidden="true" className="bc-skeleton-grid">{Array.from({length:count},(_,i)=><div className="bc-skeleton-card" key={i}><span/><span/><span/></div>)}</div></section>;
}
export function StateMessage({title,detail,action,kind="empty"}) {
 const Icon=kind==="error"||kind==="unavailable"?AlertCircle:Inbox;
 return <div className={`bc-state-message bc-state-${kind}`} role={kind==="error"?"alert":"status"}><Icon size={24} aria-hidden="true"/><strong>{title}</strong>{detail&&<p>{detail}</p>}{action}</div>;
}
