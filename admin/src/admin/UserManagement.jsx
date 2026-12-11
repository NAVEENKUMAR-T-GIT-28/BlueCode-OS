import {useState} from 'react';
import {Users,UserCheck,Sparkles,UserX,ArrowLeft} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api} from '../services/api.js';
import {PageHeading,MetricCard,StatusPill} from './AdminPresentation.jsx';
import {cols,DirectoryPanel,Tabs,Mutation} from './DirectoryPanel.jsx';
import {useAdminData} from '../hooks/useAdminData.js';
import {date,pretty,money} from '../utils/format.js';
import {Feedback} from '../components/states/Feedback.jsx';

export function UsersPage({search}){
 const [id,select]=useState(null);
 const totals=useAdminData(s=>api.users.summary({},s),'user-summary',!id);
 if(id)return <UserProfileView id={id} onBack={()=>select(null)}/>;
 const data=totals.data?.data;
 return <><PageHeading eyebrow="FOUNDER ACCOUNTS" title="User management" description="Review registered founders, workspace access and recorded activity."/>
 {data?<>
      <div className="admin-demo-banner" style={{ marginBottom: 18 }}>
        <span className="admin-demo-indicator" />
        <p>
          <strong>Single-user-per-startup policy</strong>
          <span>Each startup has one registered founder account. Workspace status determines access.</span>
        </p>
        <span className="admin-demo-badge">POLICY RULE</span>
      </div>

      <div className="admin-metric-grid">
        <article className="admin-metric">
          <div className="admin-metric-icon"><Users aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Registered users</p>
            <strong>{data.registered_founders}</strong>
            <span>Registered founder accounts</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-green"><UserCheck aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Active accounts</p>
            <strong>{data.active_workspaces}</strong>
            <span>Verified workspace access</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-teal"><Sparkles aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Recorded trials</p>
            <strong>{data.recorded_trials}</strong>
            <span>Evaluating BlueCode-OS</span>
          </div>
        </article>
        <article className="admin-metric">
          <div className="admin-metric-icon tone-amber"><UserX aria-hidden="true" /></div>
          <div className="admin-metric-copy">
            <p>Suspended accounts</p>
            <strong>{data.suspended_workspaces}</strong>
            <span>Founder-restricted access</span>
          </div>
        </article>
      </div>

</>:<Feedback state={totals}/>}
 <DirectoryPanel title="Registered users" columns={cols.users} dataset="users" planFilter load={api.users.list} search={search} statuses={['active','suspended']} onOpen={u=>select(u.id)} actionLabel="View profile"/></>;
}
export function UserProfileView({id,onBack}){
 const [tab,setTab]=useState('activity');
 const state=useAdminData(s=>api.users.detail(id,{},s),id);
 if(!state.data)return <Feedback state={state}/>;
 const u=state.data.data;
 return <><div className="admin-profile-topbar"><Button variant="outline" size="sm" onClick={onBack}><ArrowLeft/>Back to users</Button><Mutation label={u.status==='active'?'Suspend workspace':'Activate workspace'} run={()=>api.status(u.startup_id,u.status==='active'?'suspended':'active')} after={state.retry}/></div>
 <div className="admin-content-grid overview-grid"><section className="admin-panel"><div className="admin-panel-heading"><div><h2>{u.name}</h2><p>{u.email} · ID: <code>{u.id}</code></p></div><div className="admin-badge-pair"><span className="admin-scope-badge scope-individual">INDIVIDUAL USER</span></div></div>
 <div className="admin-profile-kv"><div><span>Workspace role</span><strong>{pretty(u.role)}</strong></div><div><span>Registration date</span><strong>{date(u.created_at)}</strong></div><div><span>Last login</span><strong>{date(u.last_login_at)}</strong></div></div></section>
 <section className="admin-panel"><div className="admin-panel-heading"><div><h2>{u.company_name||'Unnamed workspace'}</h2><p>Startup ID: <code>{u.startup_id}</code></p></div><span className="admin-scope-badge scope-shared">STARTUP-LEVEL SHARED</span></div><div className="admin-profile-kv"><div><span>Subscription plan</span><strong>{pretty(u.plan_code)}</strong></div><div><span>Startup status</span><StatusPill>{pretty(u.status)}</StatusPill></div><div><span>Founder cost · last 30 UTC days</span><strong>{money(u.usage_last_30_utc_days?.recorded_cost_inr)}</strong></div></div></section></div>
 <Tabs items={[[ 'activity','Feature activity'],['usage','AI & API monitoring']]} value={tab} onChange={setTab}/><DirectoryPanel key={tab} title={tab==='activity'?'Founder activity':'Recorded usage'} load={(q,s)=>api.users[tab](id,q,s)} columns={cols[tab]}/></>;
}
