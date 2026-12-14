import { clearSession, post } from "../api";

import founderLogo from "../assets/founder-logo.png";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bell,
  Compass,
  ChevronDown,
  FileBarChart2,
  Inbox,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Search,
  Settings,
  CreditCard,
  Target,
  Users,
  X,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { usePrototype } from "../context/PrototypeContext";
import { DemoNotice } from "./UI";

const navItems = [
  {
    to: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
  },
  { to: "/plans-pricing", label: "Plans and Pricing", icon: CreditCard },
  {
    to: "/startup-setup",
    label: "ICP Builder",
    icon: Target,
  },
  {
    to: "/prospects",
    label: "Prospects",
    icon: Search,
  },
  {
    to: "/leads",
    label: "Leads",
    sub: "Scored & ranked",
    icon: BarChart3,
  },
  {
    to: "/decision-makers",
    label: "Decision Makers",
    sub: "Contact list",
    icon: Users,
  },
  {
    to: "/outreach",
    label: "Outreach",
    sub: "Email workflow",
    icon: Mail,
  },
  {
    to: "/follow-ups",
    label: "Follow-ups",
    sub: "Pending queues",
    icon: Inbox,
  },
  {
    to: "/next-best-action",
    label: "Next Best Action",
    icon: Compass,
  },
  {
    to: "/pipeline",
    label: "Pipeline & Analytics",
    icon: Activity,
  },
  {
    to: "/reports",
    label: "Reports",
    sub: "Pilot & monthly",
    icon: FileBarChart2,
  },
  {
    to: "/settings",
    label: "Account settings",
    sub: "Profile & preferences",
    icon: Settings,
  },
];

export default function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    const close = e => { if (!profileRef.current?.contains(e.target)) setProfileOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const logout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try { await post('/auth/logout', {}); } catch (error) { console.warn('Server sign-out failed', error.message); }
    finally { clearSession(); window.location.replace('/login'); }
  };

  const { account } = usePrototype();
  const navigate = useNavigate();
  const location = useLocation();

  const title =
    navItems.find((item) => item.to === location.pathname)?.label ||
    "Workspace";

  const sidebar = (
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      {/* Brand */}
      <div className="brand">
        <div className="brand-mark">
          <img src={founderLogo} alt="BlueCode-OS logo" />
        </div>

        <div>
          <strong>BlueCode-OS</strong>
          <span>Sales intelligence workspace</span>
        </div>

        <button
          className="icon-button mobile-close"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        >
          <X size={18} />
        </button>
      </div>

      {/* Main navigation */}
      <div className="nav-label">WORKSPACE</div>

      <nav className="side-nav">
        {navItems.map(({ to, label, sub, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `nav-link ${isActive ? "nav-active" : ""}`
            }
          >
            <Icon size={18} strokeWidth={1.8} />

            <span className="nav-text">
              <span>{label}</span>
              {sub && <small>{sub}</small>}
            </span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom action */}
      <div className="sidebar-bottom">
        <button
          className="nav-link logout-link"
          onClick={logout}
        >
          <LogOut size={18} />
          <span>Log out</span>
        </button>
      </div>
    </aside>
  );

  return (
    <div className="app-shell">
      {sidebar}

      {/* Mobile backdrop */}
      {mobileOpen && (
        <button
          className="mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <main className="main-area">
        {/* Top bar */}
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>

            <span className="breadcrumb-muted">Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{title}</strong>
          </div>

          <div className="topbar-right">
            <span className="prototype-label">
              <span />
              {import.meta.env.VITE_LOCAL_LIVE === "1" ? "Local development · Live providers restricted" : import.meta.env.VITE_BLUECODE_LOCAL === "true" ? "Local development · Gmail and Hunter off" :
                import.meta.env.VITE_USE_MOCK === "true" ? "Interactive demo" : "Live workspace"}
            </span>

            <button
              className="icon-button"
              type="button"
              disabled
              title="Live notifications are unavailable. See recent activity on the dashboard."
              aria-label="Live notifications unavailable"
            >
              <Bell size={18} />
            </button>

            <div ref={profileRef} className="profile-dropdown-wrap" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setProfileOpen(false); }} onKeyDown={e => { if(e.key === 'Escape') setProfileOpen(false); }}>
            <button type="button" className="user-menu profile-toggle" aria-expanded={profileOpen} onClick={() => setProfileOpen(v => !v)}>
              <div className="user-avatar">
                {(account.name || "F").slice(0, 1).toUpperCase()}
              </div>

              <div>
                <strong>{account.name || "Founder"}</strong>
                <span>Founder</span>
              </div>
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            {profileOpen && <div className="profile-dropdown founder-account-menu">
              <div className="account-menu-heading"><strong>{account.name || 'Founder'}</strong><small>{account.email || 'Founder account'}</small></div>
              <button type="button" onClick={() => { setProfileOpen(false); navigate('/settings'); }}><Settings size={17}/> Account settings</button>
              <button type="button" className="account-signout" disabled={signingOut} onClick={logout}><LogOut size={17}/> {signingOut ? 'Signing out…' : 'Sign out'}</button>
            </div>}
            </div>
          </div>
        </header>

        {/* Main page content */}
        <div className="content-area">
          <DemoNotice>{import.meta.env.VITE_USE_MOCK === "true" ? "Demo mode - fictional sample data only. No live search, email delivery or payments." : undefined}</DemoNotice>

          <Outlet />

          <footer className="app-footer">
            <span>BlueCode-OS</span>
            <span>
              Founder-guided sales intelligence · {import.meta.env.VITE_BLUECODE_LOCAL === "true" ? "Local development" : import.meta.env.VITE_USE_MOCK === "true" ? "Interactive demo" : "Live workspace"}
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}
