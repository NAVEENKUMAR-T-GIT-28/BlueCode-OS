import { api } from '../api';

export const gmailStateKey = 'bluecode.gmail.oauth.state';

export async function startGmailConnection() {
  const { state, url } = await api('/outreach/mailbox/oauth/start');
  sessionStorage.setItem(gmailStateKey, state);
  window.location.assign(url);
}
