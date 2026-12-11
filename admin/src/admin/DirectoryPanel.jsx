import {useState} from 'react';
import {ChevronDown,Download,ArrowRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Panel,DataTable,StatusPill} from './AdminPresentation.jsx';
import {Feedback} from '../components/states/Feedback.jsx';
import {useAdminData} from '../hooks/useAdminData.js';
import {pretty,date,money} from '../utils/format.js';
import {api,downloadPage} from '../services/api.js';

export const column=(key,label,format)=>({key,label,value:row=>format?format(row[key]):row[key],render:row=>(format?format(row[key]):row[key])??'Unavailable'});
const status=column('status','Status',pretty);
status.render=row=><StatusPill>{pretty(row.status)}</StatusPill>;
export const company={key:'company_name',label:'Workspace',render:r=><div className="admin-company-cell"><span className="admin-company-mark">{(r.company_name||'—').slice(0,1)}</span><span><strong>{r.company_name||'Unnamed workspace'}</strong><small>{r.founder_name||r.startup_id||r.id}</small></span></div>};
export const cols={
 users:[{key:'name',label:'User',render:r=><div className="admin-company-cell"><span className="admin-company-mark">{r.name.slice(0,1)}</span><span><strong>{r.name}</strong><small>{r.email}</small></span></div>},column('role','User role',pretty),company,column('created_at','Registered',date),column('last_login_at','Last login',date),column('plan_code','Plan',pretty),status],
 workspaces:[company,column('founder_email','Founder email'),column('plan_code','Plan',pretty),status,column('created_at','Registered',date)],
 activity:[column('kind','Feature',pretty),column('startup_id','Workspace'),column('user_id','Founder'),column('created_at','Recorded',date)],
 usage:[column('kind','Operation',pretty),column('startup_id','Workspace'),column('units','Units'),column('cost_inr','Recorded cost',money),column('created_at','Recorded',date)],
 prospects:[column('company','Company'),column('startup_id','Workspace'),column('icp_fit_score','Fit score'),column('priority','Priority'),column('pipeline_status','Pipeline stage'),column('created_at','Added',date)],
 subscriptions:[column('startup_id','Workspace'),column('plan_code','Plan',pretty),status,column('started_at','Start date',date),column('ends_at','End date',date)],
 plans:[column('name','Plan'),column('price_inr','Catalog price',money),column('max_prospects','Prospect allowance'),column('max_emails','Email allowance'),column('api_cost_cap_inr','Cost limit',money)],
 email:[column('startup_id','Workspace'),column('outreach_id','Outreach'),column('submission','Submission',pretty),column('created_at','Created',date)],
 campaigns:[column('id','Campaign'),column('startup_id','Workspace'),column('founder_id','Founder'),column('cycle','Cycle',date),column('approved_at','Approved',date)],
 deliveries:[column('prospect_id','Prospect'),status,column('created_at','Created',date)],
 followups:[column('startup_id','Workspace'),column('stage','Step'),status,column('original_sent_at','Initial message',date),column('next_at','Next check',date)],
 hunter:[column('operation','Operation',pretty),column('startup_id','Workspace'),column('http_status','HTTP status'),column('reported_credits','Reported credits'),column('requested_at','Requested',date)],
 audit:[column('action','Event'),{...column('actor','Operator',v=>v?.name??'Unavailable'),sortable:false},column('resource_type','Resource'),column('resource_id','Record'),column('created_at','Recorded',date)],
 founderAudit:[column('action','Event'),column('user_id','Founder'),column('startup_id','Workspace'),column('created_at','Recorded',date)]
};
export function DirectoryPanel({title,subtitle,load,dataset,columns,search='',params={},statuses,planFilter=false,onOpen,actionLabel='View details',revision=0}){
 const [page,setPage]=useState(1),[sort,setSort]=useState(''),[order,setOrder]=useState('desc'),[status,setStatus]=useState('');
 const [exporting,busy]=useState(false),[error,setError]=useState('');
 const [planCode,setPlan]=useState('');
 const plans=useAdminData(api.subscriptions.catalog,'plan-catalog',planFilter);
 const scope=JSON.stringify([params,search,status,sort,order,planCode]);
 const [previous,remember]=useState(scope);
 if(scope!==previous){remember(scope);setPage(1);}
 const query={...params,page,pageSize:5,search,status,sort,order,planCode};
 const state=useAdminData(signal=>load(query,signal),[title,query,revision]);
 const result=state.data,visible=onOpen?[...columns,{key:'actions',label:'Actions',sortable:false,render:row=><Button variant="ghost" size="sm" onClick={()=>onOpen(row)}>{actionLabel}<ArrowRight/></Button>}]:columns;
 async function exportRows(){busy(true);setError('');try{await downloadPage(dataset,query,columns);}catch(e){setError(e.message);}finally{busy(false);}}
 return <Panel title={title} subtitle={subtitle}><div className="admin-table-tools"><div className="admin-filter-group">{statuses&&<label className="admin-filter-label"><span>Status</span><span className="admin-select-wrap"><select aria-label="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map(s=><option value={s} key={s}>{pretty(s)}</option>)}</select><ChevronDown/></span></label>}{planFilter&&<label className="admin-filter-label"><span>Plan</span><span className="admin-select-wrap"><select aria-label="Filter by plan" value={planCode} onChange={e=>setPlan(e.target.value)}><option value="">All plans</option>{plans.data?.data.map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</select><ChevronDown/></span></label>}{plans.error&&<Feedback state={plans}/>}<span className="admin-table-count">{result?result.pagination.total+' records':'—'}</span></div>
 {dataset&&<Button variant="outline" size="sm" onClick={exportRows} disabled={exporting||!result?.data.length}><Download/>Export current page</Button>}</div>{error&&<p role="alert">{error}</p>}
 {result?<DataTable rows={result.data} columns={visible} total={result.pagination.total} page={page} pageSize={5} setPage={setPage} sortBy={sort} setSortBy={setSort} sortDirection={order} setSortDirection={setOrder}/>:<Feedback state={state}/>}</Panel>;
}
export function Tabs({items,value,onChange}){
 return <div className="admin-profile-tabs">{items.map(([key,text])=><Button size="sm" key={key} variant={key===value?'default':'outline'} aria-pressed={key===value} onClick={()=>onChange(key)}>{text}</Button>)}</div>;
}
export function Mutation({label,run,after,disabled}){
 const [pending,setPending]=useState(false),[error,setError]=useState('');
 async function submit(){if(!window.confirm(label+'?'))return;setPending(true);setError('');
 try{await run();after();}catch(e){setError(e.message);}finally{setPending(false);}}
 return <><Button variant="outline" size="sm" disabled={disabled||pending} onClick={submit}>{pending?'Saving…':label}</Button>{error&&<span role="alert">{error}</span>}</>;
}
