// The discovery RPC filters by exact-fit priority before applying its limit.
export function dashboardDiscoveryOptions(environment='development') {
  return {development:['development','test'].includes(environment),view:'leads',priority:'Hot',sort:'exactFit',page:1,limit:3};
}

export function dashboardPriority(items) {
  return items.filter(l=>l.current_revision===true && Number.isInteger(l.exact_fit_score) &&
    l.exact_fit_score>=90 && l.exact_fit_score<=100)
    .map(l=>({id:l.id,company:l.company,score:l.exact_fit_score,
      person:l.contacts?.find(c=>c.primary===true)?.name,
      role:l.contacts?.find(c=>c.primary===true)?.position}))
    .sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,3);
}
