import { useEffect, useState } from "react";
import { AdminApp } from "./AdminApp.jsx";
import { AdminLoginPage } from "./AdminLoginPage.jsx";

const DEMO_SESSION_KEY = "bluecode_admin_demo_session";

const moduleByPath = {
  "/": "dashboard",
  "/users": "users",
  "/startups": "startups",
  "/workspace": "workspace",
  "/document-acceptance": "document-acceptance",
  "/document-acceptance/report": "document-acceptance-report",
  "/clickthrough": "document-acceptance",
  "/activity": "activity",
  "/ai-usage": "ai-usage",
  "/prospects": "prospects",
  "/email": "email",
  "/subscriptions": "subscriptions",
  "/apis": "apis",
  "/analytics": "analytics",
  "/support": "support",
};

export function StandaloneAdminApp() {
  const [module, setModule] = useState(() => moduleByPath[window.location.pathname] || "dashboard");
  const [isDemoAuthenticated, setIsDemoAuthenticated] = useState(
    () => sessionStorage.getItem(DEMO_SESSION_KEY) === "true",
  );

  useEffect(() => {
    const syncRoute = () => {
      setModule(moduleByPath[window.location.pathname] || "dashboard");
    };
    if (isDemoAuthenticated && window.location.pathname === "/login") {
      window.history.replaceState({}, "", "/");
      setModule("dashboard");
    }
    window.addEventListener("popstate", syncRoute);
    return () => window.removeEventListener("popstate", syncRoute);
  }, [isDemoAuthenticated]);

  const onNavigate = (path) => {
    const pathname = String(path || "/").split("?")[0];
    window.history.pushState({}, "", path);
    setModule(moduleByPath[pathname] || "dashboard");
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const onLogout = () => {
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    window.history.pushState({}, "", "/login");
    setModule("dashboard");
    setIsDemoAuthenticated(false);
  };

  const handleSignIn = async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
    sessionStorage.setItem(DEMO_SESSION_KEY, "true");
    window.history.pushState({}, "", "/");
    setModule("dashboard");
    setIsDemoAuthenticated(true);
    return { ok: true };
  };

  if (!isDemoAuthenticated) {
    return <AdminLoginPage onSignIn={handleSignIn} />;
  }

  return <AdminApp module={module} onNavigate={onNavigate} onLogout={onLogout} />;
}
