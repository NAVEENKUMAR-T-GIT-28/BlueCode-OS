// Keep canonical indices: previously rejected aliases remain rejected.
export function trackedDestination(links, index) {
  if (!Array.isArray(links) || typeof index !== 'string' || !/^(0|[1-9]\d{0,3})$/.test(index)) return null;
  const value = links[Number(index)];
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || /[\x00-\x20\x7f\\]/.test(value) || !URL.canParse(value)) return null;
  const target = new URL(value);
  return target.username || target.password ? null : value;
}

// A failed observation must not break a previously validated destination.
export async function recordObservation(message, index, destination, persist, warn = console.warn) {
  try {
    await persist({ message_id: message.id, event_key: index === null ? 'open' : 'click:' + index,
      kind: index === null ? 'OPENED' : 'CLICKED', excerpt: destination ? new URL(destination).hostname : null });
  } catch {
    warn('TRACKING_OBSERVATION_WRITE_FAILED');
  }
}
