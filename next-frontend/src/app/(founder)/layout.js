import RouteGate from '../../features/auth/RouteGate.jsx';
import "./page-accessibility.css";
import FounderShell from '../../components/founder-shell.jsx';
import WorkspaceTour from "../../features/tour/WorkspaceTour.jsx";
export default function Layout({children}){return <RouteGate area="founder"><><FounderShell>{children}</FounderShell><WorkspaceTour/></></RouteGate>;}
