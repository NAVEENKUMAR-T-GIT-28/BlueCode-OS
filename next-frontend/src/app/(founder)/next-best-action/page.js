import WorkspaceSkeleton from "../../../shared/components/ui/WorkspaceSkeleton.jsx";
import {Suspense} from "react";
import NextBestAction from "../../../features/dashboard/NextBestAction.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<WorkspaceSkeleton view="next-best-action"/>}><NextBestAction/></Suspense></div>;}
