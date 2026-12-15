import PricingSkeleton from "../../../features/subscriptions/PricingSkeleton.jsx";
import {Suspense} from "react";
import PlansPricing from "../../../features/subscriptions/PlansPricing.jsx";
import "../../(public)/legacy.css";
export default function Page(){return <div className="legacy-public"><Suspense fallback={<PricingSkeleton/>}><PlansPricing/></Suspense></div>;}
