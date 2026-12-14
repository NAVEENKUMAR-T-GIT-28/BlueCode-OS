export function reportWindow(data) {
  const from = data?.period?.from, to = data?.period?.to;
  if (typeof from !== 'string' || typeof to !== 'string') return null;
  const start = new Date(from), end = new Date(to);
  if (!Number.isFinite(+start) || !Number.isFinite(+end) || +start >= +end) return null;
  return {from:start.toISOString().slice(0,10),to:end.toISOString().slice(0,10)};
}
export function reportAvailable(data, type) {
  return ['pilot','monthly'].includes(type) && data?.eligibility?.[type === 'pilot' ? 'pilotReportReady' : 'monthlyReportReady'] === true && !!reportWindow(data) && !!data.summary;
}
export function reportStats(summary) {
  if (!summary) return null;
  return {...summary, requested:null, booked:null};
}
export function reportValue(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 'Unavailable';
}
