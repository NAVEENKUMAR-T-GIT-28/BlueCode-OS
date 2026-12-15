import WorkspaceSkeleton from "../../../shared/components/ui/WorkspaceSkeleton.jsx";
import {Suspense} from "react";
import FollowUps from "../../../features/follow-ups/FollowUps.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<WorkspaceSkeleton view="follow-ups"/>}><FollowUps/></Suspense></div>;}
