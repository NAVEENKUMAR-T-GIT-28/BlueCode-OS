import ICPSkeleton from "../../../features/icp/ICPSkeleton.jsx";
import {Suspense} from 'react';
import View from '../../../features/icp/PassiveICP.jsx';
import '../../(public)/legacy.css';
export default function Page(){return <div className="legacy-public"><Suspense fallback={<ICPSkeleton review={false}/>}><View manage review={false}/></Suspense></div>;}
