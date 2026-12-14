// No verified meeting integration exists. Preserve unknown rather than zero.
export function pipelineSummary(summary) {
  return {...summary,meetingsBooked:null,stages:{...summary?.stages,'Meeting booked':null}};
}
export function pipelineFilter(filter) {
  return ({positive:['intent','positive'],booking:['bookingLinkSent',true],
    contacted:['stage','Contacted'],followup:['followUpDue',true]})[filter]??null;
}

export function applyPipelineFilter(query,filter) {
  const predicate=pipelineFilter(filter);
  if(predicate)query=query.eq(...predicate);
  if(filter==='positive')query=query.neq('stage','Not interested');
  return query;
}
