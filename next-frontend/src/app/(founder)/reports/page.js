import WorkspaceSkeleton from "../../../shared/components/ui/WorkspaceSkeleton.jsx";
import {Suspense} from "react";
import Reports from "../../../features/analytics/Reports.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<WorkspaceSkeleton view="reports"/>}><Reports/></Suspense></div>;}
