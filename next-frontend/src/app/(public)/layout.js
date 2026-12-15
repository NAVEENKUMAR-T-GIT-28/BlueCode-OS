import RouteGate from '../../features/auth/RouteGate.jsx';
import "./legacy.css";
export default function Layout({children}){return <RouteGate area="public"><div className="legacy-public">{children}</div></RouteGate>;}
