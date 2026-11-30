import { api } from '../api';

export const gmailStateKey = 'bluecode.gmail.oauth.state';

export const disconnectGmail = () => api('/mail/auth/disconnect', { method: 'POST', credentials: 'include' });

export async function startGmailConnection() {
  const { state, url } = await api('/mail/auth/connect', { method: 'POST', credentials: 'include' });
  sessionStorage.setItem(gmailStateKey, state);
  window.location.assign(url);
}
