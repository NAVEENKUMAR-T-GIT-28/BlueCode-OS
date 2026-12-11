import { useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Zap,
} from "lucide-react";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FEATURES = [
  {
    title: "Comprehensive Analytics",
    description: "Track growth and performance",
    icon: BarChart3,
  },
  {
    title: "Secure Management",
    description: "Manage users, startups and more",
    icon: ShieldCheck,
  },
  {
    title: "Powerful Insights",
    description: "Make data-driven decisions",
    icon: Zap,
  },
];

export function AdminLoginPage({ onSignIn, authNotice }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateLogin = () => {
    const errors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = "Enter a valid email address (for example, admin@bluecode-os.com).";
    }

    if (!password) {
      errors.password = "Password is required.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    setFormError("");

    if (!validateLogin()) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (typeof onSignIn === "function") {
        const result = await onSignIn({ email: email.trim(), password });
        if (result && result.ok === false) {
          setFormError(
            result.message || "Administrator sign-in failed. Try again."
          );
        }
      } else {
        setFormError("Administrator sign-in failed. Try again.");
      }
    } catch {
      setFormError("Administrator sign-in failed. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="admin-login-shell">
      <header className="admin-login-header">
        <div className="admin-login-header-inner">
          <div className="admin-login-brand">
            <div className="admin-login-logo-box">
              <img src="/bluecode-logo.png" alt="BLUE CODE logo" />
            </div>
            <div className="admin-login-brand-copy">
              <strong>BlueCode-OS</strong>
              <span>Admin Panel</span>
            </div>
          </div>
        </div>
      </header>

      <main className="admin-login-main">
        <div className="admin-login-grid">
          <section className="admin-login-promo" aria-labelledby="admin-login-welcome">
            <span className="admin-login-badge">
              <span className="admin-login-badge-dot" aria-hidden="true" />
              Secure Admin Access
            </span>

            <h1 id="admin-login-welcome" className="admin-login-title">
              Welcome back, Admin!
              <span>Manage. Monitor. Grow.</span>
            </h1>

            <p className="admin-login-lead">
              Access your BlueCode-OS admin dashboard to monitor platform performance, manage users and startups, and track key metrics.
            </p>

            <ul className="admin-login-features">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <li key={feature.title} className="admin-login-feature-item">
                    <span className="admin-login-feature-icon" aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <div className="admin-login-feature-copy">
                      <strong>{feature.title}</strong>
                      <span>{feature.description}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="admin-login-card-wrap" aria-labelledby="admin-login-card-title">
            <div className="admin-login-card">
                  <p className="admin-login-eyebrow">ADMIN LOGIN</p>
                  <h2 id="admin-login-card-title" className="admin-login-card-heading">
                    Sign in to BlueCode-OS Admin
                  </h2>
                  <p className="admin-login-card-sub">
                    Enter your credentials to access the admin panel.
                  </p>

                  {authNotice && !formError ? (
                    <div className="admin-login-alert admin-login-alert-info" role="status">
                      <AlertCircle size={16} aria-hidden="true" />
                      <span>{authNotice}</span>
                    </div>
                  ) : null}

                  {formError ? (
                    <div className="admin-login-alert admin-login-alert-error" role="alert">
                      <AlertCircle size={16} aria-hidden="true" />
                      <span>{formError}</span>
                    </div>
                  ) : null}

                  <form className="admin-login-form" onSubmit={handleLoginSubmit} noValidate>
                    <div className="admin-login-field">
                      <label htmlFor="admin-login-email">Email Address</label>
                      <div className={`admin-login-input-wrap ${fieldErrors.email ? "has-error" : ""}`}>
                        <Mail className="admin-login-input-icon" size={16} aria-hidden="true" />
                        <input
                          id="admin-login-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          placeholder="admin@bluecode-os.com"
                          value={email}
                          onChange={(event) => {
                            setEmail(event.target.value);
                            if (fieldErrors.email) {
                              setFieldErrors((prev) => ({ ...prev, email: "" }));
                            }
                          }}
                          aria-invalid={Boolean(fieldErrors.email)}
                          aria-describedby={fieldErrors.email ? "admin-login-email-error" : undefined}
                          required
                        />
                      </div>
                      {fieldErrors.email ? (
                        <p id="admin-login-email-error" className="admin-login-field-error">
                          {fieldErrors.email}
                        </p>
                      ) : null}
                    </div>

                    <div className="admin-login-field">
                      <label htmlFor="admin-login-password">Password</label>
                      <div className={`admin-login-input-wrap ${fieldErrors.password ? "has-error" : ""}`}>
                        <Lock className="admin-login-input-icon" size={16} aria-hidden="true" />
                        <input
                          id="admin-login-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          value={password}
                          onChange={(event) => {
                            setPassword(event.target.value);
                            if (fieldErrors.password) {
                              setFieldErrors((prev) => ({ ...prev, password: "" }));
                            }
                          }}
                          aria-invalid={Boolean(fieldErrors.password)}
                          aria-describedby={fieldErrors.password ? "admin-login-password-error" : undefined}
                          required
                        />
                        <button
                          type="button"
                          className="admin-login-toggle-pw"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          onClick={() => setShowPassword((prev) => !prev)}
                        >
                          {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                        </button>
                      </div>
                      {fieldErrors.password ? (
                        <p id="admin-login-password-error" className="admin-login-field-error">
                          {fieldErrors.password}
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="submit"
                      className="admin-login-submit"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="admin-login-spinner" size={16} aria-hidden="true" />
                          <span>Signing in...</span>
                        </>
                      ) : (
                        <span>Sign In →</span>
                      )}
                    </button>
                  </form>

                  <div className="admin-login-footer-row">
                    <button
                      type="button"
                      className="admin-login-forgot"
                      disabled title="Contact your system operator for account recovery"
                    >
                      Forgot Password?
                    </button>
                  </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
