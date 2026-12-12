
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { api } from "./api";
import AppLayout from "./components/AppLayout";
import Login from "./pages/Login";
import { PublicPage } from "./components/PublicInformation";
import StartupSetup from "./pages/StartupSetup";
import ICPBuilder from "./pages/ICPBuilder";
import ICPReview from "./pages/ICPReview";
import BookingSetup from "./pages/BookingSetup";
import Dashboard from "./pages/Dashboard";
import OnboardingHome from "./pages/OnboardingHome";
import Prospects from "./pages/Prospects";
import ProspectIntelligence from "./pages/ProspectIntelligence";
import Leads from "./pages/Leads";
import DecisionMakers from "./pages/DecisionMakers";
import Outreach from "./pages/Outreach";
import FollowUps from "./pages/FollowUps";
import NextBestAction from "./pages/NextBestAction";
import Pipeline from "./pages/Pipeline";
import GmailCallback from "./pages/GmailCallback";
import SettingsPage from "./pages/SettingsPage";
import PlansPricing from "./pages/PlansPricing";
import Reports from "./pages/Reports";
import { FounderForm, RequestState, live } from "./context/FounderContext";
import { usePrototype } from "./context/PrototypeContext";

const onboardingPaths = [
  "/startup-setup",
  "/icp-builder",
  "/icp-review",
  "/booking-setup"
];


function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    if (pathname === "/outreach" && /(?:[?&])(?:id|prospectId|prospect)=/.test(search)) return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, search]);
  return null;
}

function RequireAuth({ children }) {
  const location = useLocation();
  const { hydrated, loadError, saveStatus, session } = usePrototype();
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    if(live) return;
    let alive = true;
    api('/auth/me').then(() => { if (alive) setStatus('authenticated'); }).catch(() => { if (alive) setStatus('unauthenticated'); });
    return () => { alive = false; };
  }, []);
  if(live) {
    if(session.error?.status===401) return <Navigate to="/login" replace state={{from:location.pathname}}/>;
    if(session.loading || session.error) return <RequestState request={session}/>;
    return children;
  }
  if (status === 'loading') return <div style={{ padding: 40 }}>Loading your workspace...</div>;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!hydrated) return <div style={{padding:40}}>{loadError || 'Loading workspace…'} <button onClick={()=>window.location.reload()}>Retry</button></div>;
  return <>{children}{saveStatus.startsWith('Save failed') && <div role="alert" style={{position:'fixed',bottom:0,right:0,background:'white',padding:12,zIndex:9999}}>{saveStatus} <button onClick={()=>window.location.reload()}>Reload (unsaved changes may be lost)</button></div>}</>;
}

function FlowGate({ children }) {
  const {
    icp,
    icpApproved,
    bookingUrl,
    setupComplete, onboardingComplete
  } = usePrototype();

  const location = useLocation();

  const hasBookingUrl = (() => {
    try {
      return new URL(bookingUrl).protocol === "https:";
    } catch {
      return false;
    }
  })();

  // New workspaces complete company setup first, then build and review the ICP.
  const requiredPath = onboardingComplete ? null : !setupComplete
    ? "/startup-setup"
    : !icp
      ? "/icp-builder"
      : !icpApproved
        ? "/icp-review"
        : !hasBookingUrl || !onboardingComplete
          ? "/booking-setup"
          : null;

  const currentStep = onboardingPaths.indexOf(location.pathname);
  const requiredStep = onboardingPaths.indexOf(requiredPath);

  if (
    requiredPath &&
    (currentStep === -1 || currentStep > requiredStep)
  ) {
    return <Navigate to={requiredPath} replace />;
  }

  return live ? <FounderForm key={location.pathname+location.search}>{children}</FounderForm> : children;
}

export default function App() {
  return (
    <>
    <ScrollToTop />
    <Routes>
      <Route path="/admin/login" element={<Navigate to="/login" replace />} />
      <Route path="/admin/*" element={<Navigate to="/login" replace />} />
      <Route path="/oauth/gmail/callback" element={<RequireAuth><GmailCallback /></RequireAuth>} />
      <Route path="/login" element={<Login />} />
      <Route path="/about" element={<PublicPage page="about" />} />
      <Route path="/contact" element={<PublicPage page="contact" />} />
      <Route path="/platform-terms" element={<PublicPage page="platform-terms" />} />
      <Route path="/privacy-policy" element={<PublicPage page="privacy-policy" />} />
      <Route path="/email-outreach-authorisation" element={<PublicPage page="email-outreach-authorisation" />} />
      <Route path="/subscription-policy" element={<PublicPage page="subscription-policy" />} />

      <Route
        path="/startup-setup"
        element={<RequireAuth><FlowGate><StartupSetup /></FlowGate></RequireAuth>}
      />
      <Route
        path="/icp-builder"
        element={<RequireAuth><FlowGate><ICPBuilder /></FlowGate></RequireAuth>}
      />
      <Route
        path="/icp-review"
        element={<RequireAuth><FlowGate><ICPReview /></FlowGate></RequireAuth>}
      />
      <Route
        path="/booking-setup"
        element={<RequireAuth><FlowGate><BookingSetup /></FlowGate></RequireAuth>}
      />
      <Route element={<RequireAuth><FlowGate><AppLayout /></FlowGate></RequireAuth>}>
        <Route path="/dashboard" element={<OnboardingHome />} />
        <Route path="/plans-pricing" element={<PlansPricing />} />
        <Route path="/prospects" element={<OnboardingHome unavailable="Prospects" />} />
        <Route path="/prospects/:id" element={<OnboardingHome unavailable="ProspectIntelligence" />} />
        <Route path="/leads" element={<OnboardingHome unavailable="Leads" />} />
        <Route path="/decision-makers" element={<OnboardingHome unavailable="DecisionMakers" />} />
        <Route path="/outreach" element={<OnboardingHome unavailable="Outreach" />} />
        <Route path="/follow-ups" element={<OnboardingHome unavailable="FollowUps" />} />
        <Route path="/next-best-action" element={<OnboardingHome unavailable="NextBestAction" />} />
        <Route path="/pipeline" element={<OnboardingHome unavailable="Pipeline" />} />
        <Route path="/reports" element={<OnboardingHome unavailable="Reports" />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
    </>
  );
}
