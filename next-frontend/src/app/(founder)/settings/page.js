import WorkspaceSkeleton from "../../../shared/components/ui/WorkspaceSkeleton.jsx";
import {Suspense} from "react";
import SettingsPage from "../../../features/settings/SettingsPage.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<WorkspaceSkeleton view="settings"/>}><SettingsPage/></Suspense></div>;}
