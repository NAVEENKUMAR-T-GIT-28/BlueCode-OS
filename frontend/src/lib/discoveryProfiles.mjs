// Every owned profile is browsable. Only its exact approved revision is searchable.
export function canSearch(profile) {
  return Boolean(profile?.is_approved && profile.approved_at && profile.approved_at === profile.updated_at);
}

export function discoveryProfiles(items = []) {
  return items.map(profile => ({
    id: profile.id,
    label: canSearch(profile) ? profile.name : profile.name + ' (read only)',
    searchable: canSearch(profile)
  }));
}
