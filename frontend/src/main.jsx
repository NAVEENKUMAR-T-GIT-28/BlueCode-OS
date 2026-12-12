import React from "react";
import CookieNotice from "./CookieNotice";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useLocation } from "react-router-dom";
import { PrototypeProvider } from "./context/PrototypeContext";
import { FounderProvider, live } from "./context/FounderContext";
import App from "./App";
import "./index.css";

function RoutedPrototypeProvider({ children }) {
  const { pathname } = useLocation();
  const previewMode = pathname === "/pages" || pathname.startsWith("/pages/");
  const adminMode = pathname === "/admin" || pathname.startsWith("/admin/");
  const mode = previewMode ? "page-gallery" : adminMode ? "admin-control-plane" : "workspace";
  if(live && !previewMode) return <FounderProvider>{children}</FounderProvider>;
  return <PrototypeProvider key={mode} previewMode={previewMode} noWorkspace={adminMode}>{children}</PrototypeProvider>;
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <RoutedPrototypeProvider>
        <App /><CookieNotice />
      </RoutedPrototypeProvider>
    </BrowserRouter>
  </React.StrictMode>
);
