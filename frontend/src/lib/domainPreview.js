export function validateSender(email, domain) {
  const d = String(domain || '').trim().toLowerCase();
  const e = String(email || '').trim();
  if (d.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) throw new Error('Enter a domain such as yourcompany.com, without https:// or a path.');
  if (!/^[^\s@]+@[^\s@]+$/.test(e) || e.split('@')[1].toLowerCase() !== d) throw new Error('Enter a sender email on the same domain.');
  return {email:e, domain:d};
}
export function previewRecords(domain) {
  return [1,2,3].map(n => ({type:'CNAME', name:`demo${n}._domainkey.${domain}`, value:`demo${n}.dkim.example.invalid`}));
}
