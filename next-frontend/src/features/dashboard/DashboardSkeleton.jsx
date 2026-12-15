import './DashboardSkeleton.css';
import './DashboardSections.css';
const Bar=({w='100%',h=14})=><span className="dash-skeleton-bar" style={{width:w,height:h}}/>;
const Rows=({count=3})=>Array.from({length:count},(_,i)=><div className="dash-skeleton-row" key={i}><Bar w={38} h={38}/><div><Bar w="65%"/><Bar w="90%" h={11}/></div></div>);
const Panel=({children})=><section className="panel dash-section"><Bar w="45%" h={20}/><Bar w="65%" h={12}/>{children}</section>;
export default function DashboardSkeleton(){return <div className="dashboard-redesign dash-skeleton" role="status" aria-label="Loading workspace metrics" aria-busy="true"><div aria-hidden="true" className="dash-skeleton-content">
<div className="page-header"><div><Bar w="min(420px, 80vw)" h={34}/><Bar w="min(380px, 70vw)" h={16}/></div><Bar w={180} h={44}/></div>
<div className="welcome-panel"><div className="welcome-content"><Bar w="55%" h={29}/><Bar w="95%" h={34}/><Bar w="70%" h={34}/><Bar w="100%" h={14}/><Bar w="85%" h={14}/><div className="welcome-actions"><Bar w={200} h={44}/><Bar w={90} h={16}/></div></div><div className="welcome-graphic"><div className="graphic-ring ring-a"/><div className="graphic-ring ring-b"/><div className="graphic-core"/></div></div>
<div className="stats-grid">{Array.from({length:4},(_,i)=><div className="stat-card" key={i}><Bar w={36} h={36}/><Bar w="85%"/><Bar w="25%" h={28}/><Bar w="90%" h={13}/><Bar w="60%" h={13}/></div>)}</div>
<Panel><div className="dash-pilot-grid">{Array.from({length:3},(_,i)=><div key={i}><Bar w="80%"/><Bar w="35%" h={26}/><Bar h={8}/></div>)}</div></Panel>
<div className="dashboard-grid"><Panel><Rows/></Panel><Panel><Rows/></Panel></div><div className="dashboard-grid lower-grid"><Panel><Rows count={2}/></Panel><Panel><Rows count={3}/></Panel></div>
</div></div>}
