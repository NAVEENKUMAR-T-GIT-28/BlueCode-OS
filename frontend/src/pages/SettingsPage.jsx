
import { useState } from "react";
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Link2,
  Save,
  ShieldCheck,
  Users,
  LockKeyhole,
  Mail,
  Search,
  Sparkles,
} from "lucide-react";

import { usePrototype } from "../context/PrototypeContext";
import { PageHeader, Pill } from "../components/UI";
import { SUBSCRIPTION_PLANS } from "../data/plans";

const plans = Object.values(SUBSCRIPTION_PLANS).filter(plan => plan.code !== "trial");
import MailboxSettings from '../components/MailboxSettings';

export default function SettingsPage() {
  const {
    startup,
    updateStartup,
    bookingUrl,
    updateBookingUrl,
    account,
    updateAccount,
    selectedPlan,
    selectPlan,
  } = usePrototype();

  const [company, setCompany] = useState({ ...startup });
  const [user, setUser] = useState({ ...account });
  const [link, setLink] = useState(bookingUrl);
  const [saved, setSaved] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [checkoutPlan, setCheckoutPlan] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState("card");
  const [checkoutNotice, setCheckoutNotice] = useState("");

  const validLink = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:";
    } catch {
      return false;
    }
  };

  const save = () => {
    if (!validLink(link)) {
      setLinkError(
        "Enter a complete HTTPS booking URL before saving."
      );
      return;
    }

    setLinkError("");
    updateStartup(company);
    updateAccount(user);
    updateBookingUrl(link);
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  };

  const choosePlan = (plan) => {
    selectPlan(plan.name);
    setCheckoutPlan(plan);
    setCheckoutNotice("");
    setPaymentMethod("card");
  };

  return (
    <div>
      <PageHeader
        eyebrow="WORKSPACE CONFIGURATION"
        title="Settings"
        description="Manage your startup, founder profile, meeting link, integrations and subscription allowances."
        action={
          <button
            className="button button-primary"
            onClick={save}
          >
            <Save size={16} />
            Save settings
          </button>
        }
      />

      {saved && (
        <div className="save-success">
          <CheckCircle2 size={17} />
          Settings saved in this browser for the demo.
        </div>
      )}

      <div className="settings-layout">
        <div className="settings-main">
          {/* Company Profile */}
          <section className="panel settings-panel">
            <div className="settings-section-title">
              <div className="section-icon">
                <Building2 size={19} />
              </div>

              <div>
                <h2>Company profile</h2>
                <p>
                  Startup context for prospect research and
                  personalization.
                </p>
              </div>
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label>Company name</label>
                <input
                  className="input"
                  value={company.companyName || ""}
                  onChange={(e) =>
                    setCompany((s) => ({
                      ...s,
                      companyName: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="form-field">
                <label>Target geography</label>
                <select
                  className="input"
                  value={company.geography || "India"}
                  onChange={(e) =>
                    setCompany((s) => ({
                      ...s,
                      geography: e.target.value,
                    }))
                  }
                >
                  <option>India</option>
                  <option>India and Southeast Asia</option>
                  <option>North America</option>
                  <option>United Kingdom</option>
                  <option>Global</option>
                </select>
              </div>

              <div className="form-field full-field">
                <label>Product description</label>
                <textarea
                  className="input textarea"
                  rows={3}
                  value={company.product || ""}
                  onChange={(e) =>
                    setCompany((s) => ({
                      ...s,
                      product: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="form-field full-field">
                <label>Sales objective</label>
                <input
                  className="input"
                  value="Book Qualified Discovery Conversations"
                  readOnly
                  aria-readonly="true"
                />
              </div>
            </div>
          </section>

          {/* Meeting Booking Link */}
          <section className="panel settings-panel">
            <div className="settings-section-title">
              <div className="section-icon">
                <CalendarDays size={19} />
              </div>

              <div>
                <h2>Meeting booking link</h2>
                <p>
                  Required workspace setting used for meeting
                  suggestions.
                </p>
              </div>

              <Pill tone={validLink(link) ? "green" : "orange"}>
                {validLink(link) ? "Link added" : "Required"}
              </Pill>
            </div>

            <div className="form-field">
              <label>Calendly or custom booking URL</label>

              <div className="input-with-icon">
                <Link2 size={17} />

                <input
                  className="input"
                  type="url"
                  placeholder="https://calendly.com/your-name/intro"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setLinkError("");
                  }}
                />
              </div>

              {linkError && (
                <p className="auth-error" role="alert">
                  {linkError}
                </p>
              )}

              <small className="field-help">
                Use a complete HTTPS URL. This demo saves the
                link locally; no calendar service is connected.
              </small>
            </div>

            {link && validLink(link) && (
              <div className="booking-preview">
                <CheckCircle2 size={16} />
                <span>Secure URL format looks valid.</span>

                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open booking link"
                >
                  <ArrowUpRight size={15} />
                </a>
              </div>
            )}
          </section>

          {/* Founder Profile */}
          <section className="panel settings-panel">
            <div className="settings-section-title">
              <div className="section-icon">
                <Users size={19} />
              </div>

              <div>
                <h2>Founder profile</h2>
                <p>
                  Basic details shown in your workspace.
                </p>
              </div>
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label>Display name</label>
                <input
                  className="input"
                  value={user.name || ""}
                  onChange={(e) =>
                    setUser((s) => ({
                      ...s,
                      name: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="form-field">
                <label>Work email</label>
                <input
                  className="input"
                  type="email"
                  value={user.email || ""}
                  onChange={(e) =>
                    setUser((s) => ({
                      ...s,
                      email: e.target.value,
                    }))
                  }
                />
              </div>
            </div>
          </section>

          </div>

        <aside className="settings-side">
          {/* Integrations */}
          <section className="panel settings-panel integration-settings-panel">
            <div className="settings-section-title integration-settings-heading">
              <div className="section-icon">
                <ShieldCheck size={19} />
              </div>
              <div>
                <h2>Integrations</h2>
                <p className="integration-intro">
                  Research services are managed centrally by Blue Code. You do not need to connect a separate data-provider account.
                </p>
              </div>
            </div>

            <div className="integration-row">
              <div className="integration-logo ai-logo">H</div>
              <div className="integration-copy">
                <strong>Hunter.io</strong>
                <span className="integration-description">
                  Used for supported business email discovery. Blue Code manages the provider connection; secure backend configuration is still being completed.
                </span>
              </div>
              <Pill tone="orange">Backend setup pending</Pill>
            </div>

            <div className="integration-row">
              <div className="integration-logo ai-logo">AI</div>
              <div className="integration-copy">
                <strong>AI intelligence</strong>
                <span className="integration-description">
                  Supports ICP interpretation, prospect-fit explanations, research summaries and next-best-action recommendations.
                </span>
              </div>
              <Pill>Prototype</Pill>
            </div>
          </section>
        </aside>
      </div>

      <MailboxSettings />
      <section className="panel settings-panel subscription-section">
        <div className="settings-section-title"><div className="section-icon"><CreditCard size={20}/></div><div><h2>Subscription plans</h2><p>Choose the monthly allowance that fits your sales workflow.</p></div></div>
        <div className="subscription-grid">{plans.map(p => <article className={`subscription-card ${p.name === 'Growth' ? 'subscription-growth' : ''}`} key={p.code}>
          <div className="subscription-heading"><h3>{p.name}</h3>{p.name === 'Growth' && <span className="subscription-trial">15-day free trial</span>}</div>
          <div className="subscription-price">₹{p.priceInr.toLocaleString('en-IN')}</div><p className="subscription-period">per month + GST</p>
          <ul>{[[p.prospects,'prospects'],[p.qualifiedLeads,'qualified leads'],[p.decisionMakers,'decision-makers'],[p.initialEmails,'initial emails'],[p.requiredApprovals,'founder sample approvals'],[p.firstFollowUps,'first follow-ups'],[p.secondFollowUps,'second follow-ups']].map(([count,label]) => <li key={label}><CheckCircle2 size={16}/><span>{count} {label}</span></li>)}</ul>
          <div className="subscription-total">{p.initialEmails + p.firstFollowUps + p.secondFollowUps} total campaign emails</div>
          <button type="button" className="button button-secondary" disabled>Checkout pending</button>
        </article>)}</div>
        <p className="subscription-note">Allowances reset at the start of each billing cycle. Unused allowances expire without rollover. The Growth trial includes Growth allowances. AI credit limits and paid checkout are pending activation.</p>
      </section>
    </div>
  );
}
