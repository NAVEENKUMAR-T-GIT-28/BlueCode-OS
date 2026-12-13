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

// A reload can lose the POST acknowledgement. Only an explicit click calls
// this helper. Retain the request UUID, never the criteria or provider data.
export async function submitSearch(account,profile,batchSize,submit,storage=sessionStorage){
  if(!account?.id||!account.startupId||!profile?.id||!canSearch(profile)||![25,50,100].includes(batchSize))
    throw Error('Select an approved ICP and search quantity.');
  const identity=[account.startupId,account.id,profile.id,profile.approved_at,batchSize];
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity)));
  const key='bluecode:discovery:'+Array.from(new Uint8Array(bytes)).join('.');
  const idempotencyKey=storage.getItem(key)||crypto.randomUUID();
  storage.setItem(key,idempotencyKey);
  const job=await submit({icpId:profile.id,batchSize,idempotencyKey});
  if(!job?.jobId||job.icpId!==profile.id||job.requestedCount!==batchSize)
    throw Error('Search status is unconfirmed. Refresh to check progress.');
  storage.removeItem(key);
  return job;
}
