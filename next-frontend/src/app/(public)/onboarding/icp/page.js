import { LoadingState } from "../../../../shared/components/ui/AsyncStates.jsx";
import {Suspense} from "react";
import View from "../../../../features/icp/PassiveICP.jsx";
export default function Page(){return <Suspense fallback={<LoadingState label="Loading ICP" variant="page"/>}><View review={false}/></Suspense>;}
