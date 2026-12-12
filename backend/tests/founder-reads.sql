begin;
do $test$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); o uuid:=gen_random_uuid();
  counts jsonb; stats jsonb;
begin
  insert into startups(id) values(a),(b);
  insert into prospects(id,startup_id,company,icp_fit_score) values(p,a,'One',90);
  insert into prospects(startup_id,company,icp_fit_score) values(a,'Two',null),(a,'Three',0),(b,'Other',99);
  insert into outreach(id,startup_id,prospect_id,sent_at) values(o,a,p,now()-interval '5 days');
  insert into outreach(startup_id,prospect_id) values(a,p);
  insert into outreach_replies(startup_id,outreach_id,body,intent) values(a,o,'Synthetic','positive');
  insert into decision_makers(startup_id,prospect_id,name,is_primary,verification) values(a,p,'Test contact',true,'verified');
  counts:=founder_counts(a);
  if not counts @> '{"total":3,"hot":1,"low":1,"unscored":1,"withDraft":1}' then raise exception 'Counts %',counts;end if;
  if not founder_contact_counts(a) @> '{"verified":1,"primaryContacts":1}' then raise exception 'contact summary';end if;
  if not founder_pipeline_counts(a) @> '{"positiveReplies":1,"meetingsBooked":0,"stages":{"Interested":1,"Ready to contact":2}}' then raise exception 'pipeline';end if;
  stats:=founder_report(a,now()-interval '1 day',now()+interval '1 second');
  if not stats @> '{"drafts":2,"contacted":0,"replies":1,"booked":0}' then raise exception 'period counts %',stats;end if;
  if not founder_report(a,now()-interval '7 days',now()+interval '1 second') @> '{"contacted":1}' then raise exception 'wrong period';end if;
  if has_function_privilege('anon','founder_counts(uuid)','EXECUTE') or has_table_privilege('authenticated','founder_prospect_cards','SELECT') then raise exception 'exposed projection';end if;
end $test$;
rollback;
