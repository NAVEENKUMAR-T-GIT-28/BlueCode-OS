import {api} from '../../shared/api/client.js';
export function bookingPayload(value) {
  const link = typeof value === 'string' ? value.trim() : '';
  let url;
  try { url = new URL(link); } catch { throw Error('Enter a complete secure HTTPS URL.'); }
  if (!link.startsWith('https://') || link.length > 2048 || /\s/.test(link) || !url.hostname || url.username || url.password) throw Error('Enter a complete secure HTTPS URL without credentials.');
  return {startup:{bookingUrl:link}};
}
export async function completeBooking(value, previous, request = api) {
  const payload = bookingPayload(value);
  if (payload.startup.bookingUrl !== previous) {
    const result = await request('/startup?view=founder',{method:'PATCH',body:JSON.stringify(payload)});
    if (result?.saved !== true) throw Error('Booking link save was not confirmed.');
  }
  const result = await request('/onboarding/complete',{method:'POST',body:'{}'});
  if (!result?.completedAt) throw Error('Onboarding completion was not confirmed.');
  return result;
}
