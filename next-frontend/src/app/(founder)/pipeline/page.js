import WorkspaceSkeleton from "../../../shared/components/ui/WorkspaceSkeleton.jsx";
import {Suspense} from "react";
import Pipeline from "../../../features/analytics/Pipeline.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<WorkspaceSkeleton view="pipeline"/>}><Pipeline/></Suspense></div>;}
