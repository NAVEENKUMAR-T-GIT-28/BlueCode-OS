import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { postAdmin } from '../api.js';
import './styles.css';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError(''); setSubmitting(true);
    try {
      await postAdmin('/auth/login', { email: email.trim().toLowerCase(), password });
      const from = location.state?.from;
      navigate(typeof from === 'string' && from.startsWith('/admin/') && from !== '/admin/login' ? from : '/admin', { replace: true });
    } catch (loginError) {
      setError(loginError.message || 'Administrator sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return <main className="admin-login-page">
    <form className="admin-login-card" onSubmit={submit}>
      <div className="admin-login-mark">BC</div>
      <p className="admin-eyebrow">BLUECODE OS · CONTROL PLANE</p>
      <h1>Super Admin sign in</h1>
      <p className="admin-login-description">Sign in to monitor and manage the BlueCode OS platform.</p>
      <label htmlFor="admin-email">Administrator email</label>
      <input id="admin-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
      <label htmlFor="admin-password">Password</label>
      <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      {error ? <p className="admin-login-error" role="alert">{error}</p> : null}
      <button type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in to admin'}</button>
      <Link to="/login">Founder sign in</Link>
    </form>
  </main>;
}
