'use client';

import { StateMessage } from '../../shared/components/ui/AsyncStates.jsx';
import Link from 'next/link';
import './route-error.css';

export default function FounderRouteError({reset}) {
  return <section className="bc-route-error" aria-label="Workspace page unavailable">
    <StateMessage kind="error" title="This page could not be displayed" detail="Your workspace navigation is still available. Retrying the page does not confirm or replay a previous submission. Check saved results before submitting again." action={<div className="bc-route-error-actions"><button type="button" onClick={()=>reset()}>Retry page</button><Link href="/dashboard">Back to dashboard</Link></div>}/>
  </section>;
}
