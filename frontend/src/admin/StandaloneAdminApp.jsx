import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { adminApi, clearAdminSession, patchAdmin } from '../api.js';
import { AdminApp } from './AdminApp.jsx';
import { loadAdminOverview } from './api-service.js';
import './styles.css';

const moduleByPath = {
  '/admin': 'dashboard', '/admin/': 'dashboard', '/admin/startups': 'startups',
  '/admin/activity': 'activity', '/admin/ai-usage': 'ai-usage', '/admin/prospects': 'prospects',
  '/admin/email': 'email', '/admin/subscriptions': 'subscriptions', '/admin/apis': 'apis',
  '/admin/legal': 'legal', '/admin/analytics': 'analytics', '/admin/support': 'support',
};

export function StandaloneAdminApp() {
  const location = useLocation();
  const [module, setModule] = useState(() => moduleByPath[window.location.pathname] || 'dashboard');
  const [access, setAccess] = useState({ state: 'loading', message: 'Checking Super Admin session…' });

  useEffect(() => {
    let active = true;
    adminApi('/auth/me')
      .then(({ user }) => {
        if (user?.role !== 'super_admin') throw Object.assign(new Error('Super Admin access is required.'), { status: 403 });
        return loadAdminOverview().then(() => user);
      })
      .then((user) => { if (active) setAccess({ state: 'allowed', user }); })
      .catch((error) => {
        if (active) setAccess({ state: error.status === 401 ? 'unauthenticated' : 'error', message: error.message });
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const syncRoute = () => setModule(moduleByPath[window.location.pathname] || 'dashboard');
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  const onNavigate = (path) => {
    window.history.pushState({}, '', `/admin${path === '/' ? '' : path}`);
    setModule(moduleByPath[window.location.pathname] || 'dashboard');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };
  const refreshAdminData = async () => {
    await loadAdminOverview();
    setAccess((current) => ({ ...current, refreshedAt: Date.now() }));
  };
  const changeStartupStatus = async (startup) => {
    const status = startup.platformStatus === 'active' ? 'suspended' : 'active';
    try {
      await patchAdmin(`/startups/${startup.id}/status`, { status });
      await refreshAdminData();
    } catch (error) { window.alert(error.message || 'Could not update startup access.'); }
  };
  const changeSubscriptionStatus = async (subscription, status) => {
    try {
      await patchAdmin(`/subscriptions/${subscription.subscriptionId}`, { status });
      await refreshAdminData();
    } catch (error) { window.alert(error.message || 'Could not update subscription status.'); }
  };
  const logout = async () => {
    try { await adminApi('/auth/logout', { method: 'POST' }); } catch { /* Clear the local admin token even when offline. */ }
    clearAdminSession();
    window.location.assign('/admin/login');
  };

  if (access.state === 'loading') return <main className="admin-access-message">{access.message}</main>;
  if (access.state === 'unauthenticated') return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (access.state === 'error') return <main className="admin-access-message"><h1>Admin data unavailable</h1><p>{access.message}</p><Link to="/admin/login">Return to admin sign in</Link></main>;

  return <>
    <div className="admin-panel-switch"><Link to="/login">Founder sign in</Link><span>{access.user.name} · Super Admin</span><button type="button" onClick={logout}>Sign out</button></div>
    <AdminApp module={module} onNavigate={onNavigate} adminUser={access.user} onStartupStatusChange={changeStartupStatus} onSubscriptionStatusChange={changeSubscriptionStatus} />
  </>;
}
