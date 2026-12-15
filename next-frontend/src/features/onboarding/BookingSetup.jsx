"use client";
const founderLogo = "/bluecode-logo.png";
import { useState, useRef } from "react";
import { ArrowRight, Link2, ShieldCheck, CalendarDays, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import { useAuth } from "../auth/AuthProvider.jsx";

import { Button } from "../../shared/components/ui/UI.jsx";

export default function BookingSetup() {
  const router = useRouter();
  const auth = useAuth();
  const navigation = auth.data?.navigation ?? {};
  const { bookingUrl, startup = {} } = navigation;
  const busy = useRef(false);
  const [link, setLink] = useState(bookingUrl || "");
  const [error, setError] = useState("");
  const [saving,setSaving]=useState(false);
  const [saved, setSaved] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      if(typeof auth.finishOnboarding!=="function")throw Error("Onboarding disabled");
      const result = await auth.finishOnboarding(link);
      if (result?.navigation?.onboardingComplete !== true) throw Error("Completion could not be confirmed. Reload your session before retrying.");
      setSaved(true);
      router.replace("/dashboard");
    } catch (err) { setError(err.message); }
    finally { busy.current = false; setSaving(false); }
  };

  return (
    <div className="booking-setup-page">
      <div className="setup-top">
        <Link className="brand" href="/login">
          <div className="brand-mark"><img src={founderLogo} alt="BlueCode-OS logo" /></div>
          <div><strong>BlueCode-OS</strong><span>Meeting setup</span></div>
        </Link>
        <span className="step-count">REQUIRED SETUP</span>
      </div>
      <div className="setup-progress"><span style={{ width: "100%" }} /></div>

      <main className="setup-container booking-clean-container">
        <div className="setup-step-kicker"><span>04</span> MEETING BOOKING</div>
        <h1>Let interested prospects book a conversation.</h1>
        <p className="setup-intro">Add your public scheduling link so interested prospects can choose a convenient time to meet with you.</p>

        <section className="booking-clean-card" aria-labelledby="booking-link-title">
          <div className="booking-clean-heading">
            <div className="booking-clean-icon"><CalendarDays size={27} /></div>
            <div>
              <span className="booking-clean-eyebrow">YOUR SCHEDULING LINK</span>
              <h2 id="booking-link-title">Connect your booking page</h2>
              <p>Use Calendly or another scheduling service you trust. BlueCode-OS will use this link when suggesting a meeting to a prospect.</p>
            </div>
          </div>

          <div className="calendly-guide booking-calendly-guide">
            <div className="calendly-guide-heading">
              <strong>Get started with Calendly</strong>
              <a href="https://calendly.com/" target="_blank" rel="noopener noreferrer">Visit the official Calendly website <span aria-hidden="true">↗</span></a>
            </div>
          </div>

          {auth.passive && <p role="status">Passive mode — booking saves and onboarding completion are disabled.</p>}
          <form onSubmit={submit} className="booking-clean-form">
            <label className="booking-clean-label" htmlFor="booking-url">Public booking URL</label>
            <div className="input-with-icon booking-clean-input">
              <Link2 size={20} />
              <input
                id="booking-url"
                className="input"
                type="url"
                value={link}
                onChange={(e) => { setLink(e.target.value); setError(""); }}
                placeholder="https://calendly.com/your-name"
                required
              />
            </div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="booking-clean-note">
              <ShieldCheck size={19} />
              <span>Your workspace stores the link. Scheduling, availability and bookings are handled by your external booking service.</span>
            </div>
            <div className="booking-clean-actions">
              <Button disabled={saving || typeof auth.finishOnboarding!=="function"} type="submit" icon={ArrowRight}>Save and open dashboard</Button>
              <span> You can update this link later in Settings.</span>
            </div>
          </form>
          {saved && <p className="booking-saved"><CheckCircle2 size={16} /> Link saved.</p>}
        </section>
        <p className="privacy-note">{startup.companyName ? `Workspace: ${startup.companyName}` : "Founder workspace"}</p>
      </main>
    </div>
  );
}
