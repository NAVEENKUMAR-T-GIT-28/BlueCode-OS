import { useMemo, useState } from "react";
import { Link, Route, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import AppLayout from "../components/AppLayout.jsx";
import Login from "../pages/Login.jsx";
import StartupSetup from "../pages/StartupSetup.jsx";
import ICPBuilder from "../pages/ICPBuilder.jsx";
import ICPReview from "../pages/ICPReview.jsx";
import BookingSetup from "../pages/BookingSetup.jsx";
import Dashboard from "../pages/Dashboard.jsx";
import Prospects from "../pages/Prospects.jsx";
import ProspectIntelligence from "../pages/ProspectIntelligence.jsx";
import Leads from "../pages/Leads.jsx";
import DecisionMakers from "../pages/DecisionMakers.jsx";
import Outreach from "../pages/Outreach.jsx";
import FollowUps from "../pages/FollowUps.jsx";
import NextBestAction from "../pages/NextBestAction.jsx";
import Pipeline from "../pages/Pipeline.jsx";
import Reports from "../pages/Reports.jsx";
import SettingsPage from "../pages/SettingsPage.jsx";
import { AdminApp } from "../admin/AdminApp.jsx";
import { loadAdminOverview } from "../admin/api-service.js";
import { adminApi } from "../api.js";
import "../admin/styles.css";
import "./page-gallery.css";

const founderPages = [
  { id: "login", title: "Sign in and create account", description: "Founder sign-in and registration screen.", path: "/login", component: Login },
  { id: "startup-setup", title: "Company setup", description: "Workspace profile and company setup.", path: "/startup-setup", component: StartupSetup },
  { id: "icp-builder", title: "ICP builder", description: "Build the ideal customer profile.", path: "/icp-builder", component: ICPBuilder },
  { id: "icp-review", title: "ICP review", description: "Review and approve an ICP.", path: "/icp-review", component: ICPReview },
  { id: "booking-setup", title: "Booking setup", description: "Set the discovery-call booking link.", path: "/booking-setup", component: BookingSetup },
  { id: "dashboard", title: "Dashboard", description: "Founder overview and recommended next steps.", path: "/dashboard", component: Dashboard },
  { id: "prospects", title: "Prospects", description: "Browse and filter researched companies.", path: "/prospects", component: Prospects },
  { id: "prospect-intelligence", title: "Prospect intelligence", description: "Inspect one prospect and its available context.", path: "/prospects/p1", component: ProspectIntelligence },
  { id: "leads", title: "Leads", description: "Review scored and ranked leads.", path: "/leads", component: Leads },
  { id: "decision-makers", title: "Decision makers", description: "Review matched buyer contacts.", path: "/decision-makers", component: DecisionMakers },
  { id: "outreach", title: "Outreach", description: "Review outreach drafts and approvals.", path: "/outreach", component: Outreach },
  { id: "follow-ups", title: "Follow-ups", description: "Review pending follow-up work.", path: "/follow-ups", component: FollowUps },
  { id: "next-best-action", title: "Next best action", description: "Review suggested actions for the workspace.", path: "/next-best-action", component: NextBestAction },
  { id: "pipeline", title: "Pipeline and analytics", description: "Explore pipeline progress and activity.", path: "/pipeline", component: Pipeline },
  { id: "reports", title: "Reports", description: "Review reporting and pilot summaries.", path: "/reports", component: Reports },
  { id: "settings", title: "Settings", description: "Workspace, mailbox, and account settings.", path: "/settings", component: SettingsPage },
];

const adminPages = [
  ["dashboard", "Admin dashboard"], ["startups", "Startup management"], ["activity", "User activity"],
  ["ai-usage", "AI usage"], ["prospects", "Prospect management"], ["email", "Email activity"],
  ["subscriptions", "Subscriptions"], ["apis", "API management"], ["analytics", "Reports and analytics"],
  ["support", "Support and audit logs"],
].map(([module, title]) => ({
  id: `admin-${module}`,
  title,
  description: `Admin panel: ${title.toLowerCase()}.`,
  category: "Admin panel",
  module,
}));

const pages = [
  ...founderPages.map((page) => ({ ...page, category: "Founder panel" })),
  ...adminPages,
];

function PageGalleryIndex() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All pages");
  const visiblePages = useMemo(() => pages.filter((page) => {
    const matchesCategory = category === "All pages" || page.category === category;
    const text = `${page.title} ${page.description}`.toLowerCase();
    return matchesCategory && text.includes(query.trim().toLowerCase());
  }), [category, query]);

  return <section className="page-gallery">
    <div className="page-gallery-heading">
      <div>
        <p className="page-gallery-eyebrow">FRONTEND GUIDE</p>
        <h1>Page gallery</h1>
        <p>Browse founder screens and administrator screens. Admin previews require an administrator account.</p>
      </div>
      <span className="page-gallery-count">{pages.length} screens</span>
    </div>
    <div className="page-gallery-tools">
      <label className="page-gallery-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a page" aria-label="Find a page" /></label>
      <div className="page-gallery-filters" aria-label="Filter pages">
        {["All pages", "Founder panel", "Admin panel"].map((item) => <button key={item} className={category === item ? "is-active" : ""} onClick={() => setCategory(item)}>{item}</button>)}
      </div>
    </div>
    <div className="page-gallery-grid">
      {visiblePages.map((page, index) => <Link className="page-gallery-card" key={page.id} to={`/pages/preview/${page.id}${page.id === "prospect-intelligence" ? "/p1" : ""}`}>
        <div className="page-gallery-card-top"><span>{String(index + 1).padStart(2, "0")}</span><span>{page.category}</span></div>
        <h2>{page.title}</h2>
        <p>{page.description}</p>
        <span className="page-gallery-open">Open preview <ArrowRight size={15} /></span>
      </Link>)}
      {!visiblePages.length && <p className="page-gallery-empty">No pages match that search.</p>}
    </div>
  </section>;
}

function PagePreview() {
  const { pageId, id } = useParams();
  const navigate = useNavigate();
  const page = pages.find((item) => item.id === pageId);
  const [adminModule, setAdminModule] = useState(page?.module || "dashboard");
  const [adminDataStatus, setAdminDataStatus] = useState("");
  const [adminUser, setAdminUser] = useState(null);
  useEffect(() => {
    if (!page?.module) return;
    let active = true;
    setAdminDataStatus("Checking administrator access…");
    adminApi("/auth/me")
      .then(({ user }) => {
        if (user?.role !== "super_admin") throw Object.assign(new Error("Super Admin access is required."), { status: 403 });
        if (active) setAdminUser(user);
        return loadAdminOverview();
      })
      .then(() => { if (active) setAdminDataStatus("authorized"); })
      .catch((error) => { if (active) setAdminDataStatus(error.status === 401 ? "unauthenticated" : error.status === 403 ? "forbidden" : error.message); });
    return () => { active = false; };
  }, [page?.module]);
  if (!page) return <div className="page-gallery-missing"><h1>Page not found</h1><Link to="/pages">Back to page gallery</Link></div>;

  const PreviewComponent = page.component;
  const handleAdminNavigate = (path) => setAdminModule(path === "/" ? "dashboard" : path.slice(1));
  const adminStatusNode = adminDataStatus === "unauthenticated"
    ? <div className="admin-access-message"><p>Please sign in with the dedicated Super Admin account to view this screen.</p><Link to="/admin/login" state={{ from: window.location.pathname }}>Admin sign in</Link></div>
    : adminDataStatus === "forbidden"
      ? <div className="admin-access-message"><h2>Access denied</h2><p>This account does not have administrator access.</p><Link to="/dashboard">Return to founder workspace</Link></div>
      : adminDataStatus && adminDataStatus !== "authorized"
        ? <div className="admin-access-message"><p>{adminDataStatus}</p></div>
        : null;

  return <section className="page-gallery-preview">
    <div className="page-gallery-preview-toolbar">
      <button className="page-gallery-back" onClick={() => navigate("/pages")}><ArrowLeft size={16} /> All pages</button>
      <div><span>{page.category}</span><strong>{page.title}</strong></div>
      <Link to={page.path || "/admin"} target="_blank" rel="noreferrer">Open route ↗</Link>
    </div>
    <div className="page-gallery-preview-content">
      {page.module ? (adminDataStatus === "authorized" ? <AdminApp module={adminModule} onNavigate={handleAdminNavigate} adminUser={adminUser} /> : adminStatusNode || <div className="admin-access-message">{adminDataStatus || "Checking administrator access…"}</div>) : <PreviewComponent id={id} />}
    </div>
  </section>;
}

function PageGalleryLayout() {
  return <AppLayout />;
}

export function PageGalleryRoutes() {
  return (
    <Route path="/pages" element={<PageGalleryLayout />}>
      <Route index element={<PageGalleryIndex />} />
      <Route path="preview/:pageId/:id?" element={<PagePreview />} />
    </Route>
  );
}
