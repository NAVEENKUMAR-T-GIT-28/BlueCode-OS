import DashboardSkeleton from "../../../features/dashboard/DashboardSkeleton.jsx";
import {Suspense} from "react";
import Dashboard from "../../../features/dashboard/Dashboard.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<DashboardSkeleton/>}><Dashboard/></Suspense></div>;}
