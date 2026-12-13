export function periodDays(end, now = Date.now()) {
  const remaining = Date.parse(end) - now;
  return Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining / 86400000)) : null;
}
export function periodMatches(subscription, usage) {
  return !!subscription && usage?.active === true &&
    Date.parse(subscription.started_at) === Date.parse(usage.periodStart) &&
    Date.parse(subscription.ends_at) === Date.parse(usage.periodEnd);
}
export function cancellationMessage(subscription) {
  return subscription.plan_code === 'trial'
    ? 'Cancel your trial permanently? New metered operations will stop immediately.'
    : 'Schedule cancellation at the end of this paid period? Access continues until the period ends.';
}
