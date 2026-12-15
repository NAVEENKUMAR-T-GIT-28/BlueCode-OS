import WorkspaceSkeleton from "../../../shared/components/ui/WorkspaceSkeleton.jsx";
import {Suspense} from "react";
import Outreach from "../../../features/outreach/Outreach.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<WorkspaceSkeleton view="outreach"/>}><Outreach/></Suspense></div>;}
