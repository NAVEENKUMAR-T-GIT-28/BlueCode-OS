import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Download,
  FileBarChart2,
  Gauge,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  Network,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  X,
  Zap,
} from "lucide-react";
const blueCodeLogo = { url: "/bluecode-logo.png" };
import { Button } from "@/components/ui/button";
import { Dashboard } from './Dashboard.jsx';
import { AdminPages } from './AdminPages.jsx';
const modules = [
  { id: "dashboard", path: "/", label: "Dashboard", icon: LayoutDashboard },
  { id: "users", path: "/users", label: "User management", icon: Users },
  { id: "startups", path: "/startups", label: "Startup management", icon: Building2 },
  { id: "workspace", path: "/workspace", label: "Workspace management", icon: Users },
  { id: "document-acceptance", path: "/document-acceptance", label: "Document acceptance", icon: ShieldCheck },
  { id: "activity", path: "/activity", label: "User activity", icon: Activity },
  { id: "ai-usage", path: "/ai-usage", label: "AI usage", icon: Sparkles },
  { id: "prospects", path: "/prospects", label: "Prospect management", icon: Target },
  { id: "email", path: "/email", label: "Email activity", icon: Mail },
  { id: "subscriptions", path: "/subscriptions", label: "Subscriptions", icon: CreditCard },
  { id: "apis", path: "/apis", label: "API management", icon: Network },
  { id: "analytics", path: "/analytics", label: "Reports & analytics", icon: BarChart3 },
  { id: "support", path: "/support", label: "Support & audit logs", icon: LifeBuoy },
];

const aliases={'/campaigns':'email','/followups':'email','/plans':'subscriptions','/audit':'support','/system':'support','/sessions':'support'};
export function AdminApp({user,onLogout}){
 const [path,setPath]=useState(location.pathname),[query,setQuery]=useState('');
 const [mobileOpen,setMobileOpen]=useState(false),[profileOpen,setProfileOpen]=useState(false),[notificationsOpen,setNotificationsOpen]=useState(false);
 const profileMenuRef=useRef(null),notificationMenuRef=useRef(null);
 function reset(){setPath(location.pathname);setQuery('');setMobileOpen(false);setProfileOpen(false);setNotificationsOpen(false);}
 function navigateTo(url){history.pushState({},'',url);reset();window.scrollTo(0,0);}
 useEffect(()=>{window.addEventListener('popstate',reset);return()=>window.removeEventListener('popstate',reset);},[]);
 useEffect(()=>{function close(e){if(!profileMenuRef.current?.contains(e.target))setProfileOpen(false);if(!notificationMenuRef.current?.contains(e.target))setNotificationsOpen(false);}document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[]);
 const activeModule=modules.find(m=>m.path===path||m.id===aliases[path])||modules[0],sidebarModuleId=activeModule.id;
  return (
    <div className="bluecode-admin">
      {mobileOpen ? <Button variant="ghost" className="admin-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}
      <aside className={`admin-sidebar ${mobileOpen ? "admin-sidebar-open" : ""}`}>
        <div className="admin-brand">
          <div className="brand-mark">
            <img src={blueCodeLogo.url} alt="BlueCode-OS logo" />
          </div>
          <div>
            <strong>BlueCode-OS</strong>
            <span>Sales intelligence workspace</span>
          </div>
          <Button variant="ghost" size="icon" className="admin-mobile-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X /></Button>
        </div>
        <div className="admin-workspace-tag"><ShieldCheck aria-hidden="true" /><span>Internal workspace</span><span className="admin-status-dot" /></div>
        <p className="admin-nav-label">WORKSPACE</p>
        <nav className="admin-nav" aria-label="Admin modules">
          {modules.map((item) => {
            const Icon = item.icon;
            return (
              <Button key={item.id} variant="ghost" className={`admin-nav-item ${item.id === sidebarModuleId ? "is-active" : ""}`} aria-current={item.id === sidebarModuleId ? "page" : undefined} onClick={() => navigateTo(item.path)}>
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === sidebarModuleId ? <span className="admin-nav-current" /> : null}
              </Button>
            );
          })}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-security-note"><ShieldCheck aria-hidden="true" /><p><strong>Privacy first</strong><span>Restricted administrator access.</span></p></div>
        </div>
      </aside>
      <div className="admin-main-area">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <Button variant="ghost" size="icon" className="admin-mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu /></Button>
            <div className="admin-breadcrumb"><span>BlueCode OS</span><ChevronRight aria-hidden="true" /><strong>{activeModule.label}</strong></div>
          </div>
          <div className="admin-topbar-right">
            <label className="admin-search">
              <Search aria-hidden="true" />
              <input type="search" aria-label="Search current module" placeholder="Search current module" value={query} onChange={(event) => { setQuery(event.target.value); }} />
              {query ? <Button variant="ghost" size="icon" aria-label="Clear search" onClick={() => setQuery("")}><X /></Button> : null}
            </label>
            <div className="admin-role-badge">
              <ShieldCheck aria-hidden="true" />
              <span>Admin</span>
            </div>
            <div className="admin-notification-wrap" ref={notificationMenuRef}>
              <Button variant="outline" size="icon" className="admin-notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen((open) => !open); setProfileOpen(false); }}><Bell aria-hidden="true" /><span /></Button>
              {notificationsOpen ? <div className="admin-notification-popover" role="status"><strong>System overview</strong><span>Worker heartbeat and provider health are unavailable.</span></div> : null}
            </div>
            <div className="admin-user-menu" ref={profileMenuRef}>
              <button
                type="button"
                className="admin-user-chip"
                aria-label="Admin profile"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                onClick={() => { setProfileOpen((open) => !open); setNotificationsOpen(false); }}
              >
                <span className="admin-user-avatar" title={user.name}>{user.name.slice(0,1)}</span>
                <span>
                  <strong>{user.name}</strong>
                  <small>Full Platform Access</small>
                </span>
              </button>
              {profileOpen ? (
                <div className="admin-profile-menu" role="menu" aria-label="Admin profile options">
                  <button className="admin-profile-menu-item" onClick={()=>navigateTo("/sessions")}>My sessions</button><button type="button" className="admin-profile-menu-item" role="menuitem" onClick={onLogout}>
                    <LogOut aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>
        <main className="admin-content">
<div className="admin-module-content">{path==='/'?<Dashboard onNavigate={navigateTo} search={query}/>:<AdminPages key={path} path={path} search={query} user={user} onNavigate={navigateTo}/>}</div>
 </main></div></div>);
}
