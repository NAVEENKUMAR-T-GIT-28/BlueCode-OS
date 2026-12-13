import { gmailStateKey } from '../lib/gmailConnection';
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";

export default function GmailCallback() {
  const navigate = useNavigate();
  const started = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function complete() {
      const query = new URLSearchParams(window.location.search);
      window.history.replaceState(window.history.state, "", window.location.pathname);
      const expected = sessionStorage.getItem(gmailStateKey);
      if (!expected || query.get("state") !== expected) {
        throw new Error("Start the Gmail connection again from this browser.");
      }
      sessionStorage.removeItem(gmailStateKey);
      if (query.has("error")) {
        try { await api("/mail/auth/callback?" + new URLSearchParams({ state: expected, error: "access_denied" })); }
        catch (e) { throw new Error(e.message || "Google authorization was declined."); }
        throw new Error("Google authorization was declined.");
      }
      const code = query.get("code");
      if (!code) throw new Error("Google did not return an authorization code.");
      await api("/mail/auth/callback?" + new URLSearchParams({ code, state: expected }));
      navigate("/settings", { replace: true });
    }
    complete().catch(e => setError(e.message));
  }, [navigate]);

  return <main className="panel">
    <p role="status">{error || "Connecting Gmail…"}</p>
    {error && <Link to="/settings">Return to email settings</Link>}
  </main>;
}
