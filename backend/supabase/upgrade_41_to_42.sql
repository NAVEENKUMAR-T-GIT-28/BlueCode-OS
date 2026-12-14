-- BC05/06: rejected delivery recovery and Founder review eligibility.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 41 then raise exception 'Expected schema 41'; end if; end $$;

create or replace function public.guard_followup_state() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op='UPDATE' and old.status='paused' and new.status in ('waiting','cancelled') then
   new.last_error:=null;
 end if;
 if current_user=pg_get_userbyid((select proowner from pg_proc where oid='public.guard_followup_state()'::regprocedure))
 then return new; end if;
 if tg_op='INSERT' then
   if new.stage=1 and new.status in ('new','waiting','due') and not new.approved and new.revision_id is null
      and new.send_revision is null and new.first_body='' and new.final_body='' and new.generation_epoch=0
      and new.first_sent_at is null and new.second_sent_at is null
      and exists(select from public.mail_messages where id=new.original_id and startup_id=new.startup_id
        and outreach_id=new.outreach_id and request_key='outreach:'||new.outreach_id and submission='SUBMITTED')
   then return new; end if;
 elsif (old.id,old.startup_id,old.outreach_id,old.original_id,old.original_sent_at,old.first_body,old.final_body)
       is not distinct from (new.id,new.startup_id,new.outreach_id,new.original_id,new.original_sent_at,new.first_body,new.final_body)
   and not (old.sync_blocked and not new.sync_blocked)
   and (old.status=new.status or old.status in ('new','waiting','due')
        or (old.status='paused' and new.status in ('replied','cancelled'))) then
   if (old.stage,old.first_sent_at,old.second_sent_at,old.revision_id,old.approved,old.send_revision)
      is not distinct from (new.stage,new.first_sent_at,new.second_sent_at,new.revision_id,new.approved,new.send_revision)
   then return new; end if;
   -- Only retire the stage slot for the exact settled, rejected attempt.
   -- Keep its claim ID, revision, receipt, usage key and subscription immutable.
   if old.status='due' and old.stage in (1,2) and old.approved and old.send_revision=old.revision_id
     and old.lease_id is not null and old.lease_until>clock_timestamp()
     and new.status='paused' and not new.approved and new.send_revision is null
     and new.lease_id is null and new.lease_until is null and new.retry_at is null
     and (new.stage,new.first_sent_at,new.second_sent_at,new.revision_id)
       is not distinct from (old.stage,old.first_sent_at,old.second_sent_at,old.revision_id) then
     update public.mail_messages m set request_key=m.request_key||':rejected:'||m.id
       from public.usage_events u
       where m.startup_id=old.startup_id and m.outreach_id=old.outreach_id
         and m.request_key='followup:'||old.outreach_id||':'||old.stage
         and m.draft_revision_id=old.send_revision and m.submission='SEND_FAILED'
         and u.startup_id=old.startup_id and u.operation_key='mail:'||old.send_revision
         and u.email_operation->>'claim'=m.id::text and u.email_operation->>'proof'='provider_rejection'
         and u.outcome='failed' and u.units=0;
     if found then return new; end if;
   end if;
   -- The delivery worker clears approval only after the exact authorized submission.
   if old.status='due' and old.stage in (1,2) and old.approved and old.send_revision=old.revision_id
     and new.stage=old.stage+1 and new.status in ('waiting','due') and new.revision_id is null
     and not new.approved and new.send_revision is null
     and exists(select from public.mail_messages where startup_id=old.startup_id and outreach_id=old.outreach_id
       and request_key='followup:'||old.outreach_id||':'||old.stage and draft_revision_id=old.send_revision and submission='SUBMITTED')
   then return new; end if;
 end if;
 raise exception 'Follow-up RPC required' using errcode='42501';
end $$;

-- Computed field shared by PostgREST queue filters and both analytics projections.
-- After promotion to due, next_at schedules inspection, not Founder review.
create function public.followup_actionable(public.followup_sequences)
returns boolean language sql stable strict security invoker set search_path=pg_catalog,pg_temp as $$
 select ($1).status='due' and ($1).stage in (1,2) and ($1).send_revision is null
   and not ($1).sync_blocked and (($1).lease_until is null or ($1).lease_until<=now())
   and (($1).retry_at is null or ($1).retry_at<=now())
   and ($1).second_sent_at is null
   and ((($1).stage=1 and ($1).first_sent_at is null)
     or (($1).stage=2 and ($1).first_sent_at is not null))
   and exists (
    select from public.outreach o
    join public.prospects p on p.startup_id=o.startup_id and p.id=o.prospect_id
    join public.mail_messages m on m.startup_id=o.startup_id and m.outreach_id=o.id and m.id=($1).original_id
    join public.startups w on w.id=o.startup_id and w.status='active'
    where o.id=($1).outreach_id and o.startup_id=($1).startup_id
      and m.submission='SUBMITTED' and m.request_key='outreach:'||o.id
      and (($1).stage=1 or exists(select from public.mail_messages prior
        where prior.startup_id=o.startup_id and prior.outreach_id=o.id
          and prior.request_key='followup:'||o.id||':1' and prior.submission='SUBMITTED'
          and prior.thread_id=m.thread_id and prior.recipient=m.recipient and prior.sender=m.sender))
      and p.source not ilike 'Illustrative mock record%'
      and o.status<>'replied'
      and concat_ws(' ',o.status,p.pipeline_status,p.ui->>'status',p.ui->>'intent')
        !~* '(declined|not interested|rejected|do not contact|unsubscrib|meeting booked|closed|bounced)'
      and lower(coalesce(p.ui->>'replyIntent',p.ui->>'intent','')) not in ('negative','unsubscribe')
      and not coalesce('true' in (p.ui->>'replyReceived',p.ui->>'unsubscribed',p.ui->>'doNotContact',
        p.ui->>'meetingBooked',p.ui->>'bookingLinkSent'),false)
      and exists(select from public.decision_makers dm where dm.startup_id=o.startup_id and dm.prospect_id=p.id
        and lower(dm.email)=lower(m.recipient) and (dm.data_expires_at is null or dm.data_expires_at>now()))
      and not exists(select from public.hunter_suppressions h
        where h.domain in (lower(p.domain),lower(split_part(m.recipient,'@',2))))
      and not exists(select from public.outreach_restrictions t where t.startup_id=o.startup_id
        and t.state='suppressed' and t.domain in (lower(p.domain),lower(split_part(m.recipient,'@',2))))
      and not exists(select from public.outreach x join public.outreach_replies r
        on r.startup_id=x.startup_id and r.outreach_id=x.id
        where x.startup_id=o.startup_id and x.prospect_id=p.id)
      and not exists(select from public.mail_messages x join public.mail_observations e on e.message_id=x.id
        where x.startup_id=o.startup_id and
          ((x.outreach_id=o.id and e.kind in ('REPLIED','BOUNCED','ADDRESS_NOT_FOUND'))
            or (lower(x.recipient)=lower(m.recipient) and (e.kind in ('BOUNCED','ADDRESS_NOT_FOUND')
              or (e.kind='REPLIED' and e.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))))
   )
$$;
revoke all on function public.followup_actionable(public.followup_sequences) from public,anon,authenticated;
grant execute on function public.followup_actionable(public.followup_sequences) to service_role;

create or replace view public.founder_pipeline_rows with (security_invoker=true) as
select c.startup_id,c.id,c.company,c.industry,c.person,c.score,c.status,r.intent,
 null::boolean as "meetingBooked", evidence.booking as "bookingLinkSent",(evidence.due and not evidence.stopped and r.intent is null) as "followUpDue",
 case when r.intent='negative' or evidence.stopped then 'Not interested'
 when evidence.booking then 'Booking link sent' when r.intent='positive' then 'Interested'
 when evidence.sent then 'Contacted' else 'Ready to contact' end as stage
from founder_prospect_cards c join startups w on w.id=c.startup_id
left join lateral (
 select rr.intent from outreach o join outreach_replies rr on rr.startup_id=o.startup_id and rr.outreach_id=o.id
 where o.startup_id=c.startup_id and o.prospect_id=c.id order by rr.received_at desc,rr.id limit 1
) r on true
cross join lateral (
 select exists(select from outreach o join mail_messages m on m.startup_id=o.startup_id and m.outreach_id=o.id
  where o.startup_id=c.startup_id and o.prospect_id=c.id and m.submission='SUBMITTED' and m.request_key='outreach:'||o.id) sent,
 exists(select from outreach o join mail_messages m on m.startup_id=o.startup_id and m.outreach_id=o.id
  where o.startup_id=c.startup_id and o.prospect_id=c.id and m.submission='SUBMITTED' and w.booking_url is not null
   and (m.links ? w.booking_url or w.booking_url=any(regexp_split_to_array(m.body,'[[:space:]]+')))) booking,
 exists(select from outreach o join followup_sequences f on f.startup_id=o.startup_id and f.outreach_id=o.id
  where o.startup_id=c.startup_id and o.prospect_id=c.id and public.followup_actionable(f)) due,
 exists(select from hunter_suppressions where domain=lower(c.domain)) or exists(select from outreach_restrictions where startup_id=c.startup_id and domain=lower(c.domain) and state='suppressed') stopped
) evidence
where evidence.sent or (not evidence.stopped and not exists(select from outreach_restrictions where startup_id=c.startup_id and domain=lower(c.domain))
 and exists(select from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=e.startup_id
 join discovery_items di on di.job_id=e.discovery_job_id and di.prospect_id=e.prospect_id
 join decision_makers dm on dm.startup_id=e.startup_id and dm.prospect_id=e.prospect_id and dm.id=any(di.contact_ids)
 where e.startup_id=c.startup_id and e.prospect_id=c.id and e.status='qualified' and e.qualification_blocked_reason is null
 and i.is_approved and i.approved_at=i.updated_at and e.icp_revision=i.approved_at
 and di.observed_at+interval '30 days'>now() and di.observation->>'domain'=lower(c.domain)
 and dm.email is not null and (dm.data_expires_at is null or dm.data_expires_at>now())
 and exists(select from unnest(i.roles) role where lower(trim(role))=lower(trim(dm.position)))));

create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 42 $$;
commit;
