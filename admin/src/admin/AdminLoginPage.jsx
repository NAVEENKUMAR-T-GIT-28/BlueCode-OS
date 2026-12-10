import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Zap,
} from "lucide-react";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIX_DIGIT_CODE_PATTERN = /^\d{6}$/;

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
  const [view, setView] = useState("login"); // "login" | "forgot-email" | "forgot-reset"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forgot Password state (frontend preview only)
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoveryErrors, setRecoveryErrors] = useState({});
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [isSendingCode, setIsSendingCode] = useState(false);

  const [verificationCode, setVerificationCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resetErrors, setResetErrors] = useState({});
  const [resetNotice, setResetNotice] = useState("");
  const [isResetting, setIsResetting] = useState(false);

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
            result.message || "Login interface preview only. Authentication is not connected yet."
          );
        }
      } else {
        setFormError("Login interface preview only. Authentication is not connected yet.");
      }
    } catch {
      setFormError("Login interface preview only. Authentication is not connected yet.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openForgotPassword = () => {
    setFormError("");
    setFieldErrors({});
    setRecoveryErrors({});
    setRecoveryNotice("");
    setResetErrors({});
    setResetNotice("");
    setView("forgot-email");
  };

  const backToLogin = () => {
    setRecoveryErrors({});
    setRecoveryNotice("");
    setResetErrors({});
    setResetNotice("");
    setView("login");
  };

  const handleSendVerificationCode = async (event) => {
    event.preventDefault();
    setRecoveryNotice("");
    const trimmed = recoveryEmail.trim();
    const errors = {};

    if (!trimmed) {
      errors.email = "Registered Gmail address is required.";
    } else if (!EMAIL_PATTERN.test(trimmed)) {
      errors.email = "Enter a valid email address format (for example, founder@gmail.com).";
    }

    setRecoveryErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSendingCode(true);
    await new Promise((resolve) => setTimeout(resolve, 350));
    setIsSendingCode(false);

    setRecoveryNotice(
      "Frontend preview only: In production, a 6-digit verification code would be sent to your registered email within 1 minute. Actual email delivery is not available because this project has no backend or email service."
    );
  };

  const handleResetPasswordSubmit = async (event) => {
    event.preventDefault();
    setResetNotice("");
    const errors = {};

    if (!verificationCode.trim()) {
      errors.code = "6-digit verification code is required.";
    } else if (!SIX_DIGIT_CODE_PATTERN.test(verificationCode.trim())) {
      errors.code = "Enter a valid 6-digit numeric verification code.";
    }

    if (!newPassword) {
      errors.newPassword = "New password is required.";
    } else if (newPassword.length < 8) {
      errors.newPassword = "New password must be at least 8 characters.";
    }

    if (!confirmPassword) {
      errors.confirmPassword = "Please confirm your new password.";
    } else if (confirmPassword !== newPassword) {
      errors.confirmPassword = "Passwords do not match.";
    }

    setResetErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsResetting(true);
    await new Promise((resolve) => setTimeout(resolve, 350));
    setIsResetting(false);

    setResetNotice(
      "Frontend preview only: Verification code checking and password reset cannot be completed because this project has no backend authentication or email verification service."
    );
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
              {view === "login" ? (
                <>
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
                      onClick={openForgotPassword}
                    >
                      Forgot Password?
                    </button>
                  </div>
                </>
              ) : null}

              {view === "forgot-email" ? (
                <>
                  <p className="admin-login-eyebrow">PASSWORD RECOVERY</p>
                  <h2 id="admin-login-card-title" className="admin-login-card-heading">
                    Forgot your password?
                  </h2>
                  <p className="admin-login-card-sub">
                    Enter your registered Gmail address to request a 6-digit verification code.
                  </p>

                  <div className="admin-login-step-tabs" role="tablist" aria-label="Password recovery steps">
                    <button
                      type="button"
                      role="tab"
                      aria-selected="true"
                      className="admin-login-step-tab is-active"
                    >
                      1. Registered Email
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected="false"
                      className="admin-login-step-tab"
                      onClick={() => {
                        setResetErrors({});
                        setResetNotice("");
                        setView("forgot-reset");
                      }}
                    >
                      2. Code & Reset Preview
                    </button>
                  </div>

                  {recoveryNotice ? (
                    <div className="admin-login-alert admin-login-alert-info" role="status">
                      <AlertCircle size={16} aria-hidden="true" />
                      <div>
                        <span>{recoveryNotice}</span>
                        <button
                          type="button"
                          className="admin-login-inline-action"
                          onClick={() => {
                            setResetErrors({});
                            setResetNotice("");
                            setView("forgot-reset");
                          }}
                        >
                          Preview 6-digit verification & reset step →
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <form className="admin-login-form" onSubmit={handleSendVerificationCode} noValidate>
                    <div className="admin-login-field">
                      <label htmlFor="admin-forgot-email">Email Address</label>
                      <div className={`admin-login-input-wrap ${recoveryErrors.email ? "has-error" : ""}`}>
                        <Mail className="admin-login-input-icon" size={16} aria-hidden="true" />
                        <input
                          id="admin-forgot-email"
                          name="recoveryEmail"
                          type="email"
                          autoComplete="email"
                          placeholder="Enter your registered Gmail address"
                          value={recoveryEmail}
                          onChange={(event) => {
                            setRecoveryEmail(event.target.value);
                            if (recoveryErrors.email) {
                              setRecoveryErrors((prev) => ({ ...prev, email: "" }));
                            }
                          }}
                          aria-invalid={Boolean(recoveryErrors.email)}
                          aria-describedby={recoveryErrors.email ? "admin-forgot-email-error" : undefined}
                          required
                        />
                      </div>
                      {recoveryErrors.email ? (
                        <p id="admin-forgot-email-error" className="admin-login-field-error">
                          {recoveryErrors.email}
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="submit"
                      className="admin-login-submit"
                      disabled={isSendingCode}
                    >
                      {isSendingCode ? (
                        <>
                          <Loader2 className="admin-login-spinner" size={16} aria-hidden="true" />
                          <span>Checking preview...</span>
                        </>
                      ) : (
                        <span>Send Verification Code</span>
                      )}
                    </button>
                  </form>

                  <div className="admin-login-footer-row">
                    <button type="button" className="admin-login-back" onClick={backToLogin}>
                      <ArrowLeft size={15} aria-hidden="true" />
                      <span>Back to Login</span>
                    </button>
                  </div>
                </>
              ) : null}

              {view === "forgot-reset" ? (
                <>
                  <p className="admin-login-eyebrow">VERIFICATION & RESET PREVIEW</p>
                  <h2 id="admin-login-card-title" className="admin-login-card-heading">
                    Enter verification code
                  </h2>
                  <p className="admin-login-card-sub">
                    UI preview for entering the 6-digit verification code and setting a new admin password.
                  </p>

                  <div className="admin-login-step-tabs" role="tablist" aria-label="Password recovery steps">
                    <button
                      type="button"
                      role="tab"
                      aria-selected="false"
                      className="admin-login-step-tab"
                      onClick={() => setView("forgot-email")}
                    >
                      1. Registered Email
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected="true"
                      className="admin-login-step-tab is-active"
                    >
                      2. Code & Reset Preview
                    </button>
                  </div>

                  {resetNotice ? (
                    <div className="admin-login-alert admin-login-alert-info" role="status">
                      <AlertCircle size={16} aria-hidden="true" />
                      <span>{resetNotice}</span>
                    </div>
                  ) : null}

                  <form className="admin-login-form" onSubmit={handleResetPasswordSubmit} noValidate>
                    <div className="admin-login-field">
                      <label htmlFor="admin-reset-code">6-Digit Verification Code</label>
                      <div className={`admin-login-input-wrap ${resetErrors.code ? "has-error" : ""}`}>
                        <KeyRound className="admin-login-input-icon" size={16} aria-hidden="true" />
                        <input
                          id="admin-reset-code"
                          name="verificationCode"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          autoComplete="one-time-code"
                          placeholder="Enter 6-digit verification code"
                          value={verificationCode}
                          onChange={(event) => {
                            const digitsOnly = event.target.value.replace(/\D/g, "").slice(0, 6);
                            setVerificationCode(digitsOnly);
                            if (resetErrors.code) {
                              setResetErrors((prev) => ({ ...prev, code: "" }));
                            }
                          }}
                          aria-invalid={Boolean(resetErrors.code)}
                          aria-describedby={resetErrors.code ? "admin-reset-code-error" : undefined}
                          required
                        />
                      </div>
                      {resetErrors.code ? (
                        <p id="admin-reset-code-error" className="admin-login-field-error">
                          {resetErrors.code}
                        </p>
                      ) : null}
                    </div>

                    <div className="admin-login-field">
                      <label htmlFor="admin-reset-new-password">New Password</label>
                      <div className={`admin-login-input-wrap ${resetErrors.newPassword ? "has-error" : ""}`}>
                        <Lock className="admin-login-input-icon" size={16} aria-hidden="true" />
                        <input
                          id="admin-reset-new-password"
                          name="newPassword"
                          type={showNewPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Enter new password (min 8 characters)"
                          value={newPassword}
                          onChange={(event) => {
                            setNewPassword(event.target.value);
                            if (resetErrors.newPassword) {
                              setResetErrors((prev) => ({ ...prev, newPassword: "" }));
                            }
                          }}
                          aria-invalid={Boolean(resetErrors.newPassword)}
                          aria-describedby={resetErrors.newPassword ? "admin-reset-new-pw-error" : undefined}
                          required
                        />
                        <button
                          type="button"
                          className="admin-login-toggle-pw"
                          aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                          aria-pressed={showNewPassword}
                          onClick={() => setShowNewPassword((prev) => !prev)}
                        >
                          {showNewPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                        </button>
                      </div>
                      {resetErrors.newPassword ? (
                        <p id="admin-reset-new-pw-error" className="admin-login-field-error">
                          {resetErrors.newPassword}
                        </p>
                      ) : null}
                    </div>

                    <div className="admin-login-field">
                      <label htmlFor="admin-reset-confirm-password">Confirm New Password</label>
                      <div className={`admin-login-input-wrap ${resetErrors.confirmPassword ? "has-error" : ""}`}>
                        <Lock className="admin-login-input-icon" size={16} aria-hidden="true" />
                        <input
                          id="admin-reset-confirm-password"
                          name="confirmPassword"
                          type={showConfirmPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Confirm your new password"
                          value={confirmPassword}
                          onChange={(event) => {
                            setConfirmPassword(event.target.value);
                            if (resetErrors.confirmPassword) {
                              setResetErrors((prev) => ({ ...prev, confirmPassword: "" }));
                            }
                          }}
                          aria-invalid={Boolean(resetErrors.confirmPassword)}
                          aria-describedby={resetErrors.confirmPassword ? "admin-reset-confirm-pw-error" : undefined}
                          required
                        />
                        <button
                          type="button"
                          className="admin-login-toggle-pw"
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                          aria-pressed={showConfirmPassword}
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                        >
                          {showConfirmPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                        </button>
                      </div>
                      {resetErrors.confirmPassword ? (
                        <p id="admin-reset-confirm-pw-error" className="admin-login-field-error">
                          {resetErrors.confirmPassword}
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="submit"
                      className="admin-login-submit"
                      disabled={isResetting}
                    >
                      {isResetting ? (
                        <>
                          <Loader2 className="admin-login-spinner" size={16} aria-hidden="true" />
                          <span>Checking preview...</span>
                        </>
                      ) : (
                        <span>Reset Password</span>
                      )}
                    </button>
                  </form>

                  <div className="admin-login-footer-row">
                    <button type="button" className="admin-login-back" onClick={backToLogin}>
                      <ArrowLeft size={15} aria-hidden="true" />
                      <span>Back to Login</span>
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
