import {Button} from '@/components/ui/button';

export function Feedback({state}){return state.error?<div role="alert" className="admin-empty-cell">{state.error} <Button variant="outline" size="sm" onClick={state.retry}>Retry</Button></div>:<p role="status" className="admin-empty-cell">Loading…</p>;}
