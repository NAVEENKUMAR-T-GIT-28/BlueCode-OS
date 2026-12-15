import WorkspaceSkeleton from "../../../shared/components/ui/WorkspaceSkeleton.jsx";
import {Suspense} from 'react';
import Discovery from '../../../features/discovery/Discovery.jsx';
import '../../(public)/legacy.css';
import '../../../features/discovery/Discovery.css';
export default function Page(){return <div className="legacy-public"><Suspense fallback={<WorkspaceSkeleton view="decision-makers"/>}><Discovery view="decision-makers"/></Suspense></div>;}
