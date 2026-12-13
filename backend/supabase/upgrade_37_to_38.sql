-- BC03-B3-P02. Register business intent separately from inference and accounting.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 37 then raise exception 'Expected schema 37'; end if;
end $$;

create table public.ai_business_applications (
 id uuid primary key default gen_random_uuid(),
 startup_id uuid not null,
 founder_id uuid not null,
 kind text not null check (kind in ('fit','initial','regenerate','followup')),
 operation_key text not null check (length(operation_key) between 1 and 200),
 workflow text not null,
 prompt_version text not null check (length(btrim(prompt_version)) between 1 and 64),
 model text not null check (length(btrim(model)) between 1 and 100),
 request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
 intent_hash text not null check (intent_hash ~ '^[0-9a-f]{64}$'),
 source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
 development boolean not null,
 settings jsonb not null check (jsonb_typeof(settings)='object'),
 request_id uuid,
 prospect_id uuid not null,
 evaluation_id uuid,
 icp_id uuid,
 icp_revision timestamptz,
 job_id uuid,
 batch_id uuid,
 item_index smallint check (item_index between 1 and 10),
 contact_id uuid,
 outreach_id uuid,
 sequence_id uuid references public.followup_sequences(id),
 original_id uuid,
 stage smallint,
 source_revision_id uuid,
 execution_id bigint unique references public.usage_events(id),
 state text not null default 'intent',
 created_at timestamptz not null default clock_timestamp(),
 bound_at timestamptz,
 -- Effect columns are reserved for consumer-specific atomic writers. No generic
 -- mark-applied capability, even for the service role.
 effect_revision_id uuid unique,
 applied_at timestamptz,
 unique(startup_id,operation_key),
 unique(startup_id,kind,request_id),
 unique(batch_id,item_index),
 unique(batch_id,prospect_id),
 foreign key(founder_id,startup_id) references public.users(id,startup_id),
 foreign key(prospect_id,startup_id) references public.prospects(id,startup_id),
 foreign key(evaluation_id,startup_id) references public.prospect_evaluations(id,startup_id),
 foreign key(icp_id,startup_id) references public.icps(id,startup_id),
 foreign key(job_id,startup_id) references public.discovery_jobs(id,startup_id),
 foreign key(job_id,prospect_id) references public.discovery_items(job_id,prospect_id),
 foreign key(batch_id,startup_id) references public.outreach_batches(id,startup_id),
 foreign key(contact_id,prospect_id,startup_id) references public.decision_makers(id,prospect_id,startup_id),
 foreign key(outreach_id,startup_id) references public.outreach(id,startup_id),
 foreign key(original_id,outreach_id,startup_id) references public.mail_messages(id,outreach_id,startup_id),
 foreign key(source_revision_id,startup_id) references public.outreach_draft_revisions(id,startup_id),
 foreign key(effect_revision_id,startup_id) references public.outreach_draft_revisions(id,startup_id),
 constraint ai_application_target check ((
   workflow=case when kind='fit' then 'intelligence.icp_fit' else 'outreach.generate' end
   and (kind='followup')=(sequence_id is not null) and (kind='followup')=(original_id is not null)
   and (kind='initial')=(batch_id is not null) and (kind='initial')=(item_index is not null)
   and (kind in ('regenerate','followup'))=(request_id is not null)
   and (kind in ('regenerate','followup'))=(outreach_id is not null)
   and (kind in ('initial','regenerate'))=(contact_id is not null)
   and (kind<>'followup')=(evaluation_id is not null)
   and (kind<>'followup')=(icp_revision is not null) and (kind<>'followup')=(icp_id is not null)
   and (kind<>'followup' or job_id is null)
   and case kind
    when 'fit' then stage is null and source_revision_id is null and operation_key='fit:'||evaluation_id
    when 'initial' then stage=0 and source_revision_id is null and operation_key='outreach:'||batch_id||':'||prospect_id
    when 'regenerate' then stage=0 and source_revision_id is not null and operation_key='outreach-regenerate:'||outreach_id||':'||request_id
    when 'followup' then stage in (1,2) and operation_key='followup-draft:'||sequence_id||':'||request_id
   end
 ) is true),
 constraint ai_application_state check (
   (state='intent' and execution_id is null and bound_at is null and applied_at is null and effect_revision_id is null)
   or (state='bound' and execution_id is not null and bound_at is not null and applied_at is null and effect_revision_id is null)
   or (state='applied' and execution_id is not null and bound_at is not null and applied_at is not null
       and (kind='fit')=(effect_revision_id is null)))
);
alter table public.ai_business_applications enable row level security;
revoke all on public.ai_business_applications from public,anon,authenticated,service_role;

-- Only the private qualification transaction may publish a fit effect.
create function public.guard_ai_application() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op in ('TRUNCATE','DELETE') then raise exception 'Retain AI application' using errcode='23514'; end if;
 if tg_op='INSERT' and new.state='intent' then return new; end if;
 if tg_op='UPDATE' and old.state='intent' and new.state='bound'
    and (to_jsonb(new)-array['execution_id','state','bound_at']) =
        (to_jsonb(old)-array['execution_id','state','bound_at'])
    and exists(select from public.usage_events u where u.id=new.execution_id
     and u.startup_id=new.startup_id and u.user_id=new.founder_id and u.operation_key=new.operation_key
     and u.allowance_category='ai' and u.outcome='pending' and u.ai_dispatched_at is null
     and u.ai_request_hash=new.request_hash and u.runtime_ai->>'workflow'=new.workflow
     and u.runtime_ai->>'promptVersion'=new.prompt_version and u.runtime_ai->>'model'=new.model)
 then return new; end if;
 if tg_op='UPDATE' and old.kind='fit' and old.state='bound' and new.state='applied'
    and (to_jsonb(new)-array['state','applied_at'])=(to_jsonb(old)-array['state','applied_at'])
    and exists(select from public.prospect_evaluations e join public.usage_events u
       on u.id=new.execution_id and u.startup_id=e.startup_id and u.operation_key=e.operation_key
       where e.id=new.evaluation_id and e.startup_id=new.startup_id and e.operation_key=new.operation_key
        and e.status<>'fit_processing' and e.completed_at is not null and u.outcome='confirmed')
 then return new; end if;
 if tg_op='UPDATE' and old.kind in ('initial','regenerate') and old.state='bound' and new.state='applied'
    and (to_jsonb(new)-array['state','applied_at','effect_revision_id'])=(to_jsonb(old)-array['state','applied_at','effect_revision_id'])
    and exists(select from public.outreach_draft_revisions r join public.outreach o on o.id=r.outreach_id
       join public.ai_execution_results x on x.execution_id=new.execution_id
       where r.id=new.effect_revision_id and r.stage=0 and r.startup_id=new.startup_id and r.approved_at is null
        and o.status='draft' and o.prospect_id=new.prospect_id and o.evaluation_id=new.evaluation_id
        and o.decision_maker_id=new.contact_id and r.context_snapshot->>'operation'=new.operation_key
        and r.subject=x.result->>'subject' and r.body=x.result->>'body' and r.settings=new.settings
        and ((new.kind='initial' and o.batch_id=new.batch_id and r.revision=1)
          or (new.kind='regenerate' and o.id=new.outreach_id and r.revision=1+(select revision from public.outreach_draft_revisions where id=new.source_revision_id))))
 then return new; end if;
 if tg_op='UPDATE' and old.kind='followup' and old.state='bound' and new.state='applied'
    and (to_jsonb(new)-array['state','applied_at','effect_revision_id'])=(to_jsonb(old)-array['state','applied_at','effect_revision_id'])
    and exists(select from public.outreach_draft_revisions r join public.followup_sequences s on s.revision_id=r.id
      join public.ai_execution_results x on x.execution_id=new.execution_id
      where r.id=new.effect_revision_id and s.id=new.sequence_id and s.startup_id=new.startup_id
      and r.startup_id=new.startup_id and r.outreach_id=new.outreach_id and r.stage=new.stage
      and not s.approved and r.approved_at is null and r.body=x.result->>'body' and r.context_snapshot->>'operation'=new.operation_key)
 then return new; end if;
 raise exception 'Immutable AI application' using errcode='23514';
end $$;
revoke all on function public.guard_ai_application() from public,anon,authenticated,service_role;
create trigger guard_ai_application before insert or update or delete on public.ai_business_applications
 for each row execute function public.guard_ai_application();
create trigger retain_ai_applications before truncate on public.ai_business_applications
 for each statement execute function public.guard_ai_application();

-- P04. Rebuild the same server-owned prompt inputs at registration, binding,
-- dispatch and application. No contact, product or recipient supplied by HTTP.
-- Acquire domain locks without waiting behind a Hunter cleanup that may
-- already need a workspace or prospect row we own. Re-read after acquisition.
create function public.lock_ai_domains(company text,recipient text default null) returns void
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'AI application requires read committed'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended(lower(company),1))
    or (recipient is not null and not pg_try_advisory_xact_lock(hashtextextended(lower(recipient),1)))
 then raise exception 'Suppression busy' using errcode='40001'; end if;
end $$;
revoke all on function public.lock_ai_domains(text,text) from public,anon,authenticated,service_role;

create function public.outreach_input(sid uuid,actor uuid,eid uuid,cid uuid,settings jsonb,development boolean)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare lead jsonb; person jsonb; profile public.startups; founder text; recipient_domain text; criteria jsonb; context jsonb;
begin
 select * into strict profile from public.startups where id=sid and status='active' and onboarding_completed_at is not null for share;
 select name into strict founder from public.users where startup_id=sid and id=actor and role='owner' for share;
 select jsonb_build_object('roles',i.roles,'pain_points',i.pain_points,'objective',i.objective) into strict criteria
   from public.prospect_evaluations e join public.icps i on i.id=e.icp_id and i.startup_id=e.startup_id
   join public.discovery_items d on d.job_id=e.discovery_job_id and d.prospect_id=e.prospect_id and d.startup_id=sid
   join public.decision_makers m on m.startup_id=sid and m.prospect_id=e.prospect_id and m.id=cid
   join public.prospects p on p.startup_id=sid and p.id=e.prospect_id
   where e.startup_id=sid and e.id=eid and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    and d.observed_at+interval '30 days'>clock_timestamp()
    and (m.data_expires_at is null or m.data_expires_at>clock_timestamp())
    and (p.data_expires_at is null or p.data_expires_at>clock_timestamp()) for share of e,i,d,m,p;
 lead:=public.read_discovery(sid,actor,jsonb_build_object('view','contacts','evaluationId',eid,
    'development',development,'page',1,'limit',1))#>'{items,0}';
 select value into strict person from jsonb_array_elements(lead->'contacts') where value->>'id'=cid::text;
 recipient_domain:=lower(split_part(person->>'email','@',2));
 perform public.lock_ai_domains(lead->>'domain',recipient_domain);
 if exists(select from public.hunter_suppressions where lower(domain) in (lower(lead->>'domain'),recipient_domain))
    or exists(select from public.outreach_restrictions where startup_id=sid and domain=recipient_domain and state='suppressed')
    or nullif(lead->>'domain','') is null or nullif(person->>'email','') is null or person->>'email'~'[[:space:]]'
    or exists(select from public.outreach_restrictions where startup_id=sid and domain=lower(lead->>'domain'))
    or exists(select from public.mail_messages x join public.mail_observations obs on obs.message_id=x.id
        where x.startup_id=sid and lower(x.recipient)=lower(person->>'email')
         and (obs.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or
              (obs.kind='REPLIED' and obs.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
 then raise exception 'Invalid contact'; end if;
 context:=jsonb_build_object('company',lead->'company','product',profile.product,'position',person->'position',
   'name',person->'name','signature',jsonb_build_array(founder,profile.company_name),'icp',criteria,'settings',settings,
   'evidence',jsonb_strip_nulls(jsonb_build_object('company',lead->'company','industry',nullif(lead->>'industry',''),
     'description',nullif(lead->>'description',''),'position',person->'position')));
 if settings->>'callToAction'='booking' then
   if coalesce(profile.booking_url,'')!~*'^https://(www\.)?calendly\.com/' then raise exception 'Invalid booking URL'; end if;
   context:=context||jsonb_build_object('bookingUrl',profile.booking_url);
 end if;
 return jsonb_build_object('context',context,'recipient',person->>'email','domain',lower(lead->>'domain'),'prospectId',lead->'id');
end $$;
revoke all on function public.outreach_input(uuid,uuid,uuid,uuid,jsonb,boolean) from public,anon,authenticated,service_role;

-- Owner-only. The caller has locked workspace, Founder, operation and subscription.
-- Take target locks only after those locks. The discovery/follow-up claimers
-- hold just their own row; never wait on a delivery reservation from here.
-- Invalidating transitions must fence even an empty first draft.
alter table public.followup_sequences add column generation_epoch bigint not null default 0;
alter table public.mailbox_connections add column generation_identity uuid not null default gen_random_uuid();
create function public.fence_followup_generation() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if tg_table_name='mailbox_connections' then
   new.generation_identity:=gen_random_uuid();
 else
   new.generation_epoch:=old.generation_epoch+case when new.stage is distinct from old.stage
     or (old.status is distinct from new.status and new.status not in ('waiting','due'))
     or (old.status='due' and new.status='waiting') then 1 else 0 end;
 end if;
 return new;
end $$;
revoke all on function public.fence_followup_generation() from public,anon,authenticated,service_role;
create trigger followup_generation_epoch before update on public.followup_sequences
 for each row execute function public.fence_followup_generation();
-- OAuth connection upserts explicitly write email, including same-address replacements.
-- Credential rotation only updates the cipher and refresh metadata.
create trigger mailbox_generation_identity before insert or update of email,generation_identity on public.mailbox_connections
 for each row execute function public.fence_followup_generation();
create trigger mailbox_generation_connection before update of connected on public.mailbox_connections
 for each row when(old.connected is distinct from new.connected) execute function public.fence_followup_generation();

-- Share hunter_suppress's domain namespace across direct DML and discovery 451.
create function public.serialize_followup_suppression() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(lower(new.domain),1));
 return new;
end $$;
revoke all on function public.serialize_followup_suppression() from public,anon,authenticated,service_role;
create trigger tenant_followup_suppression before insert or update on public.outreach_restrictions
 for each row when(new.state='suppressed') execute function public.serialize_followup_suppression();
create trigger global_followup_suppression before insert or update on public.hunter_suppressions
 for each row execute function public.serialize_followup_suppression();

-- P05: reconstruct the exact server-owned follow-up prompt.
create function public.followup_input(a public.ai_business_applications) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare m public.mail_messages; p public.prospects; profile public.startups; person public.decision_makers; prior jsonb;
begin
 select * into strict m from public.mail_messages where id=a.original_id and startup_id=a.startup_id for share;
 select * into strict p from public.prospects where id=a.prospect_id and startup_id=a.startup_id for share;
 select * into strict profile from public.startups where id=a.startup_id and status='active' and onboarding_completed_at is not null for share;
 select * into strict person from public.decision_makers where startup_id=a.startup_id and prospect_id=p.id
   and lower(email)=lower(m.recipient) and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 perform 1 from public.mailbox_connections where startup_id=a.startup_id and provider='google' and connected
   and not reauth_required and email=m.sender for share;
 if not found then raise exception 'Invalid follow-up mailbox'; end if;
 if p.pipeline_status~*'(declined|not interested|rejected|do not contact|unsubscrib|meeting booked|closed|bounced)'
   or coalesce(p.ui->>'status','')~*'(declined|not interested|rejected|do not contact|unsubscrib|meeting booked|closed|bounced)'
   or lower(coalesce(p.ui->>'replyIntent',p.ui->>'intent','')) in ('negative','unsubscribe')
   or p.ui->>'replyReceived'='true' or p.ui->>'unsubscribed'='true' or p.ui->>'doNotContact'='true'
   or p.ui->>'meetingBooked'='true' or p.ui->>'bookingLinkSent'='true'
   or exists(select from public.outreach_restrictions where startup_id=a.startup_id and domain=lower(p.domain) and state='suppressed')
   or exists(select from public.mail_messages x join public.mail_observations obs on obs.message_id=x.id
      where x.startup_id=a.startup_id and lower(x.recipient)=lower(m.recipient)
      and (obs.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or (obs.kind='REPLIED' and obs.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
 then raise exception 'Invalid follow-up recipient'; end if;
 select jsonb_agg(jsonb_build_object('subject',subject,'body',body) order by request_key desc) into prior
   from public.mail_messages where startup_id=a.startup_id and outreach_id=a.outreach_id and submission='SUBMITTED'
   and (id=m.id or (a.stage=2 and request_key='followup:'||a.outreach_id||':1'));
 if jsonb_array_length(prior) is distinct from a.stage::integer then raise exception 'Missing sent context'; end if;
 return jsonb_build_object('company',p.company,'product',profile.product,'position',person.position,
   'signature',profile.company_name,'name',person.name,'contactId',person.id,'settings',a.settings,'prior',prior,'evidence',jsonb_build_object('company',p.company));
end $$;
revoke all on function public.followup_input(public.ai_business_applications) from public,anon,authenticated,service_role;

create function public.ai_application_source(a public.ai_business_applications, recovery_token uuid default null) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp set timezone='UTC' as $$
declare
 e public.prospect_evaluations; j public.discovery_jobs; b public.outreach_batches;
 o public.outreach; s public.followup_sequences; r public.outreach_draft_revisions;
 m public.mail_messages; previous public.mail_messages; p public.prospects;
 mailbox_identity uuid; recipient_domain text; observation jsonb; source jsonb; lead jsonb; contact jsonb; t timestamptz;
begin
 if a.kind in ('regenerate','followup') then
   if a.kind='followup' then
     select * into strict s from public.followup_sequences where id=a.sequence_id and startup_id=a.startup_id
       and outreach_id=a.outreach_id and original_id=a.original_id and stage=a.stage
       and revision_id is not distinct from a.source_revision_id and status='due'
       and not approved and send_revision is null and not sync_blocked and (lease_until is null or lease_until<=clock_timestamp()) for share;
   end if;
   select * into strict o from public.outreach where id=a.outreach_id and startup_id=a.startup_id and prospect_id=a.prospect_id for share;
   if a.source_revision_id is not null then
     select * into strict r from public.outreach_draft_revisions where id=a.source_revision_id
       and startup_id=a.startup_id and outreach_id=o.id and stage=a.stage for share;
     if exists(select from public.outreach_draft_revisions where outreach_id=o.id and stage=a.stage and revision>r.revision)
       then raise exception 'Stale revision'; end if;
   end if;
 end if;
 if a.kind='followup' then
   if o.status<>'sent' or (r.id is null and exists(select from public.outreach_draft_revisions where outreach_id=o.id and stage=a.stage)) or (r.id is not null and r.approved_at is not null) or a.settings is distinct from '{"callToAction":"reply"}'::jsonb then raise exception 'Invalid follow-up state'; end if;
   select * into strict m from public.mail_messages where id=s.original_id and startup_id=a.startup_id
     and outreach_id=o.id and request_key='outreach:'||o.id and submission='SUBMITTED'
     and thread_id is not null and gmail_id is not null and body is not null for share;
   select * into strict p from public.prospects where startup_id=a.startup_id and id=o.prospect_id for share;
   recipient_domain:=lower(split_part(m.recipient,'@',2));
   perform public.lock_ai_domains(p.domain,recipient_domain);
   select generation_identity into strict mailbox_identity from public.mailbox_connections
     where startup_id=a.startup_id and provider='google' for share;
   if s.stage=2 then
     select * into strict previous from public.mail_messages where startup_id=a.startup_id
       and outreach_id=o.id and request_key='followup:'||o.id||':1' and submission='SUBMITTED'
       and thread_id=m.thread_id and sender=m.sender and recipient=m.recipient and body is not null for share;
   end if;
   if exists(select from public.mail_messages x join public.mail_observations obs on obs.message_id=x.id
             where x.startup_id=a.startup_id and x.outreach_id=o.id and obs.kind in ('REPLIED','BOUNCED','ADDRESS_NOT_FOUND'))
      or exists(select from public.outreach_replies where startup_id=a.startup_id and outreach_id=o.id)
      or exists(select from public.hunter_suppressions where lower(domain) in (recipient_domain,lower(p.domain)))
      or exists(select from public.outreach_restrictions where startup_id=a.startup_id and domain=recipient_domain and state='suppressed')
      or not exists(select from public.decision_makers where startup_id=a.startup_id and prospect_id=o.prospect_id
                     and lower(email)=lower(m.recipient) and (data_expires_at is null or data_expires_at>clock_timestamp()))
   then raise exception 'Invalid follow-up context'; end if;
   source:=jsonb_build_array(s.id,s.generation_epoch,mailbox_identity,s.stage,s.approved,s.first_sent_at,m.id,m.thread_id,m.sender,m.recipient,
     m.gmail_id,m.subject,m.body,previous.id,previous.gmail_id,previous.subject,previous.body,r.id,r.content_hash,r.approved_at,public.followup_input(a));
 else
   select * into strict e from public.prospect_evaluations where id=a.evaluation_id and startup_id=a.startup_id
    and prospect_id=a.prospect_id and icp_id=a.icp_id and icp_revision=a.icp_revision
    and discovery_job_id is not distinct from a.job_id for share;
   perform 1 from public.icps where startup_id=a.startup_id and id=e.icp_id and is_approved
     and approved_at=updated_at and approved_at=e.icp_revision for share;
   if not found then raise exception 'Stale ICP'; end if;
   if a.kind='fit' then
     if not exists(select from public.startups where id=a.startup_id and onboarding_completed_at is not null and status='active')
       or e.status<>'fit_processing' or e.request_key is null or e.mode<>'icp_fit_only'
       or e.prompt_version<>a.prompt_version or e.scoring_version<>'1'
       or e.criteria_snapshot->'mappingBlockedReason' is distinct from 'null'::jsonb
       or nullif(btrim(e.criteria_snapshot#>>'{company,type}'),'') is null
       or not exists(select from public.prospect_icps where startup_id=a.startup_id and prospect_id=e.prospect_id and icp_id=e.icp_id for share)
     then raise exception 'Invalid fit intent'; end if;
     if a.job_id is not null then
       select * into strict j from public.discovery_jobs where id=a.job_id and startup_id=a.startup_id
        and founder_id=a.founder_id and status='qualifying' and not stopped and icp_id=e.icp_id
        and revision=e.icp_revision and pending_op is null and
         ((recovery_token is null and lease_token::text||':'||e.prospect_id=e.request_key)
          or lease_token=recovery_token) for share;
       select jsonb_build_array(j.criteria_snapshot,d.observation,d.company_type,d.observed_at)
        into observation from public.discovery_items d join public.prospects q on q.id=d.prospect_id and q.startup_id=d.startup_id
        where d.job_id=j.id and d.startup_id=a.startup_id and d.prospect_id=e.prospect_id
          and d.issue is null and d.observation->>'domain'=lower(q.domain) and d.observed_at+interval '30 days'>clock_timestamp() for share of d;
       if not found then raise exception 'Invalid observation'; end if;
     end if;
   else
     if a.kind='initial' then
       select * into strict b from public.outreach_batches where id=a.batch_id and startup_id=a.startup_id
        and user_id=a.founder_id and status='generating' and requested_count>=a.item_index and settings=a.settings for share;
       if exists(select from public.outreach where batch_id=b.id and prospect_id=e.prospect_id) then raise exception 'Already drafted'; end if;
     elsif o.status<>'draft' or o.evaluation_id is distinct from e.id or o.decision_maker_id is distinct from a.contact_id
           or r.approved_at is not null then raise exception 'Invalid regeneration'; end if;
     if a.prompt_version<>'1' then raise exception 'Unsupported draft version'; end if;
     contact:=public.outreach_input(a.startup_id,a.founder_id,e.id,a.contact_id,a.settings,a.development);
     if (contact->>'prospectId')::uuid is distinct from a.prospect_id
        or (a.kind='regenerate' and (r.recipient is distinct from contact->>'recipient' or r.settings<>a.settings
           or r.context_snapshot->>'domain' is distinct from contact->>'domain'
           or o.approved_at is not null or o.subject<>r.subject or o.body<>r.body))
     then raise exception 'Invalid regeneration'; end if;
   end if;
   source:=jsonb_build_array(e.id,e.icp_id,e.icp_revision,e.criteria_snapshot,e.scoring_version,e.prompt_version,
     e.mode,e.status,e.discovery_job_id,observation,b.request_key,b.requested_count,contact,r.id,r.content_hash,r.approved_at,r.subject,r.body,r.context_snapshot);
 end if;
 select * into strict p from public.prospects where id=a.prospect_id and startup_id=a.startup_id for share;
 if a.kind='fit' then perform public.lock_ai_domains(p.domain); end if;
 t:=clock_timestamp();
 if (p.data_expires_at is not null and p.data_expires_at<=t)
    or exists(select from public.hunter_suppressions where lower(domain)=lower(p.domain))
    or (j.id is not null and (j.lease_until is null or j.lease_until<=t))
 then raise exception 'Invalid business context'; end if;
 return encode(sha256(convert_to(jsonb_build_array(source,p.domain,p.company)::text,'UTF8')),'hex');
exception when no_data_found or too_many_rows then raise exception 'Invalid business context' using errcode='22023';
end $$;
revoke all on function public.ai_application_source(public.ai_business_applications,uuid) from public,anon,authenticated,service_role;

-- One item per call. A batch consumer must register its whole selection in
-- one transaction before dispatch. target is a strict wire format, not storage.
create function public.prepare_ai_application(sid uuid, actor uuid, op text, application_kind text,
 workflow_name text, version text, model_name text, request_hash text, target jsonb, generation_settings jsonb,
 development boolean default false, worker_token uuid default null) returns uuid
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; prior public.ai_business_applications; expected jsonb; u public.usage_events;
begin
 u:=public.lock_ai_execution(sid,actor,op);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 if jsonb_typeof(target) is distinct from 'object' or jsonb_typeof(generation_settings) is distinct from 'object'
    or octet_length(generation_settings::text)>262144 or development is null or application_kind is null
    or workflow_name is null or version is null or model_name is null or request_hash is null or op is null
 then raise exception 'Invalid AI intent' using errcode='22023'; end if;
 a.intent_hash:=encode(sha256(convert_to(jsonb_build_array(application_kind,workflow_name,version,model_name,
   request_hash,target,generation_settings,development)::text,'UTF8')),'hex');
 select * into prior from public.ai_business_applications where startup_id=sid and operation_key=op for update;
 if found then
   if prior.founder_id<>actor or prior.intent_hash<>a.intent_hash then raise exception 'Conflicting AI intent' using errcode='23514'; end if;
   return prior.id;
 end if;
 -- Existing or historical executions can never be adopted, including an
 -- interrupted legacy reservation without a dispatch marker.
 if u.id is not null then raise exception 'Unbound existing execution' using errcode='23514'; end if;
 perform 1 from public.subscriptions where startup_id=sid and status in ('active','trialing')
  and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if not exists(select from public.startups where id=sid and onboarding_completed_at is not null) then raise exception 'ONBOARDING_REQUIRED'; end if;
 a.id:=gen_random_uuid(); a.startup_id:=sid; a.founder_id:=actor; a.kind:=application_kind; a.operation_key:=op;
 a.workflow:=workflow_name; a.prompt_version:=version; a.model:=model_name; a.request_hash:=request_hash;
 a.settings:=generation_settings; a.development:=development; a.state:='intent'; a.created_at:=clock_timestamp();
 if a.kind in ('fit','initial') then
   a.evaluation_id:=(target->>'evaluationId')::uuid;
   expected:=jsonb_build_object('evaluationId',a.evaluation_id);
   if a.kind='initial' then
     a.batch_id:=(target->>'batchId')::uuid; a.item_index:=(target->>'itemIndex')::smallint;
     a.contact_id:=(target->>'contactId')::uuid; a.stage:=0;
     expected:=expected||jsonb_build_object('batchId',a.batch_id,'itemIndex',a.item_index,'contactId',a.contact_id);
   end if;
 elsif a.kind in ('regenerate','followup') then
   a.request_id:=(target->>'requestId')::uuid; a.source_revision_id:=(target->>'revisionId')::uuid;
   expected:=jsonb_build_object('requestId',a.request_id,'revisionId',a.source_revision_id);
   if a.kind='regenerate' then
     a.outreach_id:=(target->>'outreachId')::uuid; a.stage:=0;
     select evaluation_id,decision_maker_id into strict a.evaluation_id,a.contact_id
       from public.outreach where id=a.outreach_id and startup_id=sid;
     expected:=expected||jsonb_build_object('outreachId',a.outreach_id);
   else
     a.sequence_id:=(target->>'sequenceId')::uuid; a.stage:=(target->>'stage')::smallint;
     select s.outreach_id,s.original_id,o.prospect_id into strict a.outreach_id,a.original_id,a.prospect_id
       from public.followup_sequences s join public.outreach o on o.id=s.outreach_id and o.startup_id=s.startup_id
       where s.id=a.sequence_id and s.startup_id=sid;
     expected:=expected||jsonb_build_object('sequenceId',a.sequence_id,'stage',a.stage);
   end if;
 end if;
 if expected is distinct from target then raise exception 'Invalid AI target' using errcode='22023'; end if;
 if a.kind<>'followup' then
   select prospect_id,icp_id,icp_revision,discovery_job_id into strict a.prospect_id,a.icp_id,a.icp_revision,a.job_id
     from public.prospect_evaluations where id=a.evaluation_id and startup_id=sid;
 end if;
 if a.kind='fit' and a.job_id is not null then
   if worker_token is null or not exists(select from public.discovery_jobs where id=a.job_id
     and startup_id=sid and lease_token=worker_token and founder_id=actor for share)
   then raise exception 'Lease lost' using errcode='42501'; end if;
 elsif worker_token is not null then raise exception 'Unexpected lease' using errcode='22023'; end if;
 a.source_hash:=public.ai_application_source(a);
 insert into public.ai_business_applications select a.*;
 return a.id;
exception when no_data_found or too_many_rows then raise exception 'Invalid AI target' using errcode='22023';
end $$;
revoke all on function public.prepare_ai_application(uuid,uuid,text,text,text,text,text,text,jsonb,jsonb,boolean,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.prepare_ai_application(uuid,uuid,text,text,text,text,text,text,jsonb,jsonb,boolean,uuid) to service_role;

-- B1 writes the first fingerprint in the same transaction as reservation.
-- AFTER lets the identity guard inspect the actual ledger row. Raising rolls
-- back the reservation/claim or dispatch marker before any provider call.
create function public.bind_ai_application() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; t timestamptz;
begin
 select * into a from public.ai_business_applications where startup_id=new.startup_id and operation_key=new.operation_key for update;
 if not found then
   if new.runtime_ai->>'workflow'='intelligence.icp_fit' then raise exception 'Fit intent required' using errcode='42501'; end if;
   if new.operation_key like 'outreach:%' or new.operation_key like 'outreach-regenerate:%' or new.operation_key like 'followup-draft:%'
   then raise exception 'Outreach intent required' using errcode='42501'; end if;
   return new;
 end if;
 if a.kind='initial' and (select count(*) from public.ai_business_applications where batch_id=a.batch_id)
     is distinct from (select requested_count from public.outreach_batches where id=a.batch_id)
 then raise exception 'Incomplete batch'; end if;
 if (a.founder_id,a.workflow,a.prompt_version,a.model,a.request_hash) is distinct from
    (new.user_id,new.runtime_ai->>'workflow',new.runtime_ai->>'promptVersion',new.runtime_ai->>'model',new.ai_request_hash)
    or a.state='applied' or (a.execution_id is not null and a.execution_id<>new.id)
    or (new.ai_dispatched_at is not null and a.execution_id is distinct from new.id)
 then raise exception 'Conflicting AI execution' using errcode='23514'; end if;
 if a.source_hash is distinct from public.ai_application_source(a) then raise exception 'Stale business source' using errcode='23514'; end if;
 t:=clock_timestamp();
 if new.ai_claimed_at+interval '60 seconds'<=t or not exists(select from public.subscriptions
    where startup_id=a.startup_id and id=new.subscription_id and status in ('active','trialing') and started_at<=t and ends_at>t)
 then raise exception 'Expired AI authorization' using errcode='42501'; end if;
 if a.state='intent' then
   update public.ai_business_applications set state='bound',execution_id=new.id,bound_at=t where id=a.id;
 end if;
 return new;
end $$;
revoke all on function public.bind_ai_application() from public,anon,authenticated,service_role;
create trigger bind_ai_application after update of ai_request_hash,ai_dispatched_at on public.usage_events
 for each row when (new.ai_request_hash is not null) execute function public.bind_ai_application();

-- Recovery is a read, never a call to claim, dispatch or settle. The first
-- lookup can recover the exact BIGINT as text after an interrupted claim.
create function public.read_ai_application(sid uuid,actor uuid,application_id uuid,op text,execution_id bigint default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; response jsonb;
begin
 u:=public.lock_ai_execution(sid,actor,op);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 select * into a from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor and operation_key=op;
 if not found or a.execution_id is distinct from u.id or (execution_id is not null and a.execution_id is distinct from execution_id)
 then raise exception 'Denied' using errcode='42501'; end if;
 response:=jsonb_build_object('applicationId',a.id,'state',a.state,'executionId',a.execution_id::text);
 if a.state='applied' then
   return response||jsonb_build_object('effectId',coalesce(a.effect_revision_id,a.evaluation_id));
 end if;
 if execution_id is null then return response; end if;
 if not exists(select from public.subscriptions where startup_id=sid and status in ('active','trialing')
     and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 return response||jsonb_build_object('execution',public.retrieve_ai_execution_result(
   sid,actor,op,a.execution_id,a.workflow,a.prompt_version,a.model,a.request_hash));
end $$;
revoke all on function public.read_ai_application(uuid,uuid,uuid,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.read_ai_application(uuid,uuid,uuid,text,bigint) to service_role;

-- Managed operations must never fall through to a receipt-only writer.
-- Follow-up receipt writers retain the P02 fence.
create function public.guard_managed_business_write() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare managed boolean;
begin
 if current_user <> (select pg_get_userbyid(relowner) from pg_class where oid='public.ai_business_applications'::regclass) then
   raise exception 'Managed AI application required' using errcode='42501'; end if;
 select exists(select from public.ai_business_applications a where a.startup_id=new.startup_id
       and a.operation_key=new.context_snapshot->>'operation') into managed;
 if not managed then raise exception 'Managed AI application required' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function public.guard_managed_business_write() from public,anon,authenticated,service_role;
create trigger managed_followup_write before insert or update of context_snapshot on public.outreach_draft_revisions
 for each row when (new.stage>0 and new.context_snapshot->>'operation' is not null) execute function public.guard_managed_business_write();

-- BC03-B3-P03. The evaluation keyed by job and prospect drives both discovery
-- progress and contact eligibility. Never overwrite shared prospect scores.
revoke insert,update,delete,truncate,trigger on public.prospect_evaluations from public,anon,authenticated,service_role;
-- Keep the original snapshot builder private. Require a locked Founder
-- identity before accepting a reservation, including for jobless requests.
alter function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) rename to reserve_fit_snapshot;
revoke all on function public.reserve_fit_snapshot(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
create function public.begin_fit_evaluation(sid uuid,actor uuid,pid uuid,iid uuid,job uuid,req text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found then raise exception 'Denied'; end if;
 perform 1 from public.users where startup_id=sid and id=actor and role='owner' for share;
 if not found then raise exception 'Denied'; end if;
 if job is not null then
   perform 1 from public.discovery_jobs j join public.discovery_items d on d.job_id=j.id and d.startup_id=j.startup_id
    where j.startup_id=sid and j.id=job and j.founder_id=actor and j.icp_id=iid and j.status='qualifying'
     and not j.stopped and j.pending_op is null and j.lease_until>clock_timestamp()
     and req=j.lease_token::text||':'||pid and d.prospect_id=pid and d.issue is null for share of j,d;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 return public.reserve_fit_snapshot(sid,actor,pid,iid,job,req);
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) to service_role;

-- Protect the business operation namespace on both sides of any change.
-- Generic BC-07 functions are invokers. Only the application transaction
-- may write the per-prospect qualification event through them.
create function public.guard_fit_allowance() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if ((tg_op<>'INSERT' and old.operation_key like 'qualified:%') or
     (tg_op<>'DELETE' and new.operation_key like 'qualified:%')) and
    current_user<>pg_get_userbyid((select proowner from pg_proc where oid='public.guard_fit_allowance()'::regprocedure))
 then raise exception 'Qualification application required' using errcode='42501'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.guard_fit_allowance() from public,anon,authenticated,service_role;
create trigger guard_fit_allowance before insert or update or delete on public.usage_events
 for each row execute function public.guard_fit_allowance();

-- Same order as icp-fit.js: ECMAScript trim, NFKC, locale-neutral lowercase.
-- Use the Unicode collation even in a C-locale disposable cluster.
do $$ begin
 if to_regcollation('pg_catalog."pg_unicode_fast"') is not null then
   create collation public.fit_unicode from pg_catalog."pg_unicode_fast";
 else
   create collation public.fit_unicode from pg_catalog."und-x-icu";
 end if;
end $$;
create function public.fit_label(v text) returns text
language sql immutable strict security invoker set search_path=pg_catalog,pg_temp as $$
 select lower(normalize(btrim(v,U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'),NFKC)
   collate public.fit_unicode)
$$;
revoke all on function public.fit_label(text) from public,anon,authenticated,service_role;

-- Private schema-25 writer. The current lease fences writes independently
-- of the immutable request key recorded by the original worker.
create function public.write_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb, worker_token uuid) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if (e.discovery_job_id is not null and not exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and j.lease_token=worker_token and not j.stopped
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain)))) or not (e.criteria_snapshot ? 'mappingBlockedReason') then
   raise exception 'Invalid evaluation context';
 end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status';
 op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed')
    or not (result ? 'fitScore') or jsonb_typeof(result->'fitScore') not in ('number','null')
    or jsonb_typeof(result->'confidence') not in ('number','null')
    or jsonb_typeof(result->'components') <> 'object' then
   raise exception 'Invalid result';
 end if;
 fit:=(result->>'fitScore')::numeric;
 if fit not between 0 and 100 or (result->>'confidence')::numeric not between 0 and 100
    or (fit is null and result->>'confidence' is not null)
    or (s='fit_passed' and (fit is null or fit<70))
    or (s='fit_failed' and fit>=70)
    or (s in ('insufficient_data','failed') and fit is not null)
    or (fit is null and result #>> '{components,relevance}' is not null)
    or exists (select from jsonb_each(result->'components') c
               where case jsonb_typeof(c.value)
                 when 'null' then false
                 when 'number' then c.value::numeric not between 0 and 100
                 else true end) then
   raise exception 'Invalid result';
 end if;

 -- Only a confirmed, deterministic exclusion can fail fit without a score.
 if s='fit_failed' and fit is null then
   if result->>'reason' is distinct from 'confirmed_exclusion' or result->>'aiReceipt' is not null
      or jsonb_typeof(result->'excluded') is distinct from 'array' then
     raise exception 'Invalid exclusion';
   end if;
   if jsonb_array_length(result->'excluded')=0 or exists (
     select from jsonb_array_elements_text(result->'excluded') as x(field)
     where field is null or field not in ('industry','geography','size','type')
        or not exists (
          select from jsonb_array_elements_text(e.criteria_snapshot->'exclusions'->field) as v(label)
          where public.fit_label(label) =
                public.fit_label(e.criteria_snapshot->'company'->>field)
        )
   ) then raise exception 'Invalid exclusion'; end if;
 elsif result ? 'excluded' or result->>'reason'='confirmed_exclusion' then
   raise exception 'Invalid exclusion';
 end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then
   -- Keep the original input and accounting link. Never publish stale model output.
   update prospect_evaluations
      set status='failed', reason='STALE_ICP_REVISION', qualification_blocked_reason=null,
          fit_score=null, exact_fit_score=null, final_score=null, confidence=null,
          components='{}', evidence='[]', operation_key=coalesce(op,e.operation_key),
          completed_at=clock_timestamp()
    where id=eid and startup_id=sid;
   return 'failed';
 end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r='duplicate' then raise exception 'Conflicting qualification allowance';
 elsif r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;

revoke all on function public.write_fit_evaluation(uuid,uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;

-- No caller-supplied scores or AI receipts. A terminal failed execution
-- can record failure only. Pending and uncertain executions stay recoverable.
create or replace function public.finish_fit_evaluation(sid uuid,actor uuid,eid uuid,result jsonb) returns text
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare u public.usage_events; token uuid; e public.prospect_evaluations;
begin
 u:=public.lock_ai_execution(sid,actor,'fit:'||eid);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 if result->>'aiReceipt' is not null or ((u.id is not null or exists(select from public.ai_business_applications
    where startup_id=sid and evaluation_id=eid and kind='fit')) and
    (u.outcome is distinct from 'failed' or result->>'status' is distinct from 'failed'))
 then raise exception 'Managed AI application required' using errcode='42501'; end if;
 select * into strict e from public.prospect_evaluations where startup_id=sid and id=eid for update;
 token:=(result->>'workerToken')::uuid;
 if e.discovery_job_id is not null then
   perform 1 from public.discovery_jobs where id=e.discovery_job_id and startup_id=sid and founder_id=actor
    and lease_token=token and e.request_key=token::text||':'||e.prospect_id for update;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 if u.id is not null then result:='{"status":"failed","reason":"AI_EXECUTION_FAILED","fitScore":null}'::jsonb; end if;
 return public.write_fit_evaluation(sid,actor,eid,result,token);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) to service_role;

-- Reconstruct rubric v1 from the frozen input and validated B2 payload.
-- Only the model's relevance contributes to the deterministic weighted sum.
create function public.derive_fit_result(snapshot jsonb, payload jsonb, op text) returns jsonb
language plpgsql immutable security invoker set search_path=pg_catalog,pg_temp as $$
declare refs jsonb:=payload->'evidenceReferences'; missing jsonb:=payload->'missingInformation';
 components jsonb:='{}'; field text; company text; points int; total int:=0; score numeric; status text;
begin
 if (jsonb_typeof(payload)='object' and payload ?& array['reasoning','status','evidenceReferences','missingInformation','businessRelevanceScore','confidence']
   and payload-array['reasoning','status','evidenceReferences','missingInformation','businessRelevanceScore','confidence']='{}'
   and jsonb_typeof(payload->'reasoning')='string' and length(payload->>'reasoning')<=400 and payload->>'reasoning'~'[^[:space:]]'
   and jsonb_typeof(refs)='array' and jsonb_typeof(missing)='array' and jsonb_array_length(missing)<=5
   and not exists(select from jsonb_array_elements(missing) v where jsonb_typeof(v)<>'string' or length(v#>>'{}')>120 or (v#>>'{}')!~'[^[:space:]]')
   and refs <@ '["company_description","founder_offering","icp_criteria"]'::jsonb
   and jsonb_array_length(refs)=(select count(distinct value) from jsonb_array_elements(refs))
   and ((payload->>'status'='evaluated' and jsonb_typeof(payload->'businessRelevanceScore')='number'
      and jsonb_typeof(payload->'confidence')='number' and (payload->>'confidence')::numeric between 0 and 100
      and (payload->>'businessRelevanceScore')::numeric between 0 and 100 and refs ?& array['company_description','founder_offering'])
    or (payload->>'status'='insufficient_data' and payload->'businessRelevanceScore'='null'
      and payload->'confidence'='null' and jsonb_array_length(missing)>0))) is not true
 then raise exception 'Invalid stored fit result'; end if;
 foreach field in array array['industry','geography','size','type'] loop
   company:=public.fit_label(snapshot->'company'->>field);
   if nullif(company,'') is null or coalesce(jsonb_array_length(snapshot->'criteria'->field),0)=0
      or exists(select from jsonb_array_elements_text(snapshot->'exclusions'->field) x where public.fit_label(x)=company)
   then raise exception 'Invalid fit snapshot'; end if;
   points:=case when exists(select from jsonb_array_elements_text(snapshot->'criteria'->field) x
          where public.fit_label(x)=company) then 100 else 0 end;
   components:=components||jsonb_build_object(field,points);
   total:=total+points*case field when 'industry' then 30 when 'type' then 10 else 20 end;
 end loop;
 components:=components||jsonb_build_object('relevance',payload->'businessRelevanceScore');
 score:=(total+20*(payload->>'businessRelevanceScore')::numeric)/100;
 status:=case when score is null then 'insufficient_data' when score>=70 then 'fit_passed' else 'fit_failed' end;
 return jsonb_build_object('status',status,'fitScore',score,'components',components,'confidence',payload->'confidence',
   'reason',payload->'reasoning','evidenceReferences',refs,'aiReceipt',jsonb_build_object('operationKey',op));
end $$;
revoke all on function public.derive_fit_result(jsonb,jsonb,text) from public,anon,authenticated,service_role;

create function public.apply_fit_application(sid uuid,actor uuid,eid uuid,worker_token uuid,execution_id bigint,
 recovery_period uuid default null)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare u public.usage_events; a public.ai_business_applications; e public.prospect_evaluations;
 result jsonb; response jsonb; outcome text; expires timestamptz; lease timestamptz; t timestamptz;
begin
 u:=public.lock_ai_execution(sid,actor,'fit:'||eid);
 select * into a from public.ai_business_applications where startup_id=sid and founder_id=actor
    and evaluation_id=eid and kind='fit' for update;
 if not found or execution_id is null or u.id is distinct from execution_id or a.execution_id is distinct from execution_id
   or u.outcome is distinct from 'confirmed' or a.state not in ('bound','applied')
   or not exists(select from public.startups where id=sid and status='active')
 then raise exception 'Invalid fit execution' using errcode='42501'; end if;
 if a.state='applied' then
   select coalesce(qualification_blocked_reason,status) into strict outcome from public.prospect_evaluations
     where startup_id=sid and id=eid and operation_key=a.operation_key and status<>'fit_processing';
   return outcome;
 end if;
 -- Automatic application is restricted to the original period. An explicit
 -- recovery must name the exact new period, never a floating "current" flag.
 if not exists(select from public.startups where id=sid and onboarding_completed_at is not null)
 then raise exception 'ONBOARDING_REQUIRED'; end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
   and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if a.job_id is not null then
   select lease_until into lease from public.discovery_jobs where id=a.job_id and startup_id=sid and founder_id=actor
    and lease_token=worker_token and status='qualifying' and not stopped and lease_until>clock_timestamp() for update;
   if not found then raise exception 'Lease lost' using errcode='42501'; end if;
 elsif worker_token is not null then raise exception 'Unexpected lease' using errcode='22023'; end if;
 select * into strict e from public.prospect_evaluations where id=eid and startup_id=sid and status='fit_processing'
   and prospect_id=a.prospect_id and icp_id=a.icp_id and icp_revision=a.icp_revision
   and discovery_job_id is not distinct from a.job_id for update;
 -- Retain the legacy stale, jobless diagnostic (no score or allowance).
 perform 1 from public.icps where id=e.icp_id and startup_id=sid and is_approved and updated_at=approved_at
   and approved_at=e.icp_revision for share;
 if found or a.job_id is not null or recovery_period is not null then
   if public.ai_application_source(a,worker_token) is distinct from a.source_hash then raise exception 'Stale business source'; end if;
 end if;
 response:=public.retrieve_ai_execution_result(sid,actor,a.operation_key,u.id,a.workflow,a.prompt_version,a.model,a.request_hash);
 if response->>'status' is distinct from 'completed' then raise exception 'Missing fit result'; end if;
 result:=public.derive_fit_result(e.criteria_snapshot,response->'result',a.operation_key);
 outcome:=public.write_fit_evaluation(sid,actor,eid,result,worker_token);
 t:=clock_timestamp();
 update public.ai_business_applications set state='applied',applied_at=t where id=a.id and state='bound';
 if not found then raise exception 'Conflicting application'; end if;
 t:=clock_timestamp();
 if expires<=t or lease<=t or outcome='SUBSCRIPTION_REQUIRED' then raise exception 'Expired fit authorization'; end if;
 return outcome;
end $$;
revoke all on function public.apply_fit_application(uuid,uuid,uuid,uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.apply_fit_application(uuid,uuid,uuid,uuid,bigint,uuid) to service_role;

-- Claimers know the job and current lease only. Resolve the original execution
-- internally, without revealing its ownership token or invoking inference.
create function public.recover_discovery_fit(sid uuid,actor uuid,jid uuid,token uuid) returns text
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications;
begin
 if not exists(select from public.discovery_jobs j join public.users f on f.id=j.founder_id and f.startup_id=j.startup_id
   where j.startup_id=sid and j.id=jid and j.founder_id=actor and f.role='owner' and j.lease_token=token
    and j.status='qualifying' and not j.stopped and j.lease_until>clock_timestamp())
 then raise exception 'Lease lost' using errcode='42501'; end if;
 select b.* into a from public.ai_business_applications b join public.usage_events u on u.id=b.execution_id
   join public.subscriptions s on s.id=u.subscription_id and s.startup_id=sid
   join public.icps i on i.id=b.icp_id and i.startup_id=sid and i.is_approved and i.approved_at=i.updated_at and i.approved_at=b.icp_revision
   join public.startups w on w.id=sid and w.status='active' and w.onboarding_completed_at is not null
   where b.startup_id=sid and b.founder_id=actor and b.job_id=jid and b.kind='fit' and b.state='bound'
    and u.outcome='confirmed' and s.status in ('active','trialing') and s.started_at<=clock_timestamp() and s.ends_at>clock_timestamp()
   order by b.created_at limit 1;
 if not found then return null; end if;
 return public.apply_fit_application(sid,actor,a.evaluation_id,token,a.execution_id);
end $$;
revoke all on function public.recover_discovery_fit(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.recover_discovery_fit(uuid,uuid,uuid,uuid) to service_role;

-- BC03-B3-P04. The batch row and all item intents are registered together.
revoke insert,update,delete,truncate,trigger on public.outreach_batches from public,anon,authenticated,service_role;
revoke truncate,trigger on public.outreach,public.outreach_draft_revisions from public,anon,authenticated,service_role;

-- Direct stage-zero writes cannot substitute for a generated or approved revision.
-- Preserve the existing dispatcher's status/sent_at transitions.
create function public.guard_initial_draft() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if current_user<>pg_get_userbyid((select proowner from pg_proc where oid='public.guard_initial_draft()'::regprocedure)) then
   if tg_table_name='outreach_draft_revisions' then
     raise exception 'Revision RPC required' using errcode='42501';
   elsif (tg_op='INSERT' and (new.batch_id is not null or new.evaluation_id is not null
       or new.draft_provider is not null or new.draft_model is not null or new.draft_generated_at is not null))
     or (tg_op='UPDATE' and (old.draft_provider,old.draft_model,old.draft_generated_at,old.batch_id)
        is distinct from (new.draft_provider,new.draft_model,new.draft_generated_at,new.batch_id))
   or (tg_op='DELETE' and old.evaluation_id is not null)
     or (tg_op='UPDATE' and (old.evaluation_id is not null or new.evaluation_id is not null) and
       (to_jsonb(old)-array['status','sent_at','updated_at'] is distinct from to_jsonb(new)-array['status','sent_at','updated_at']
        or (new.status is distinct from old.status and not (new.status='replied'
          or (old.status='queued' and new.status='sending')
          or (old.status in ('sending','uncertain') and new.status in ('sent','failed','uncertain'))))))
   then raise exception 'Initial draft RPC required' using errcode='42501'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.guard_initial_draft() from public,anon,authenticated,service_role;
create trigger guard_initial_draft before insert or update or delete on public.outreach for each row execute function public.guard_initial_draft();
create trigger guard_initial_revision before insert or update or delete on public.outreach_draft_revisions for each row execute function public.guard_initial_draft();

-- Retain the deployed manual review and dispatch checks behind a stage-zero
-- gate. The former receipt-only create branch is no longer callable.
alter function public.outreach_revision(uuid,uuid,text,jsonb) rename to review_initial_revision;
revoke all on function public.review_initial_revision(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.outreach_revision(sid uuid,actor uuid,action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if action is null or action not in ('edit','approve','revoke','enqueue','check')
 then raise exception 'Managed draft required' using errcode='42501'; end if;
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select from public.users where id=actor and startup_id=sid and role='owner' for share)
    or not exists(select from public.outreach_draft_revisions where id=(payload->>'revisionId')::uuid and startup_id=sid and stage=0)
 then raise exception 'Denied' using errcode='42501'; end if;
 return public.review_initial_revision(sid,actor,action,payload);
end $$;
revoke all on function public.outreach_revision(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.outreach_revision(uuid,uuid,text,jsonb) to service_role;

create function public.refresh_initial_batch(bid uuid) returns void
language sql security invoker set search_path=pg_catalog,pg_temp as $$
 update public.outreach_batches b set status=x.status from (
   select case when bool_and(a.state='applied') then 'completed'
     when bool_or(a.state<>'applied' and u.outcome is distinct from 'failed') then 'generating'
     when bool_or(a.state='applied') then 'partial' else 'failed' end status
    from public.ai_business_applications a left join public.usage_events u on u.id=a.execution_id
    where a.batch_id=bid and a.kind='initial'
 ) x where b.id=bid and b.status is distinct from x.status
$$;
revoke all on function public.refresh_initial_batch(uuid) from public,anon,authenticated,service_role;

-- First call previews server inputs. Registration checks the same inputs
-- under lock and rolls back the entire selection on any mismatch. Replaying
-- the request key never creates a second batch or adopts a historical one.
create function public.outreach_generation(sid uuid,actor uuid,request_id uuid,selection jsonb,
 generation_settings jsonb,development boolean,plans jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 regen boolean:=jsonb_typeof(selection)='object'; count_items int; idx int; chosen jsonb; plan jsonb;
 b public.outreach_batches; a public.ai_business_applications; u public.usage_events;
 r public.outreach_draft_revisions; o public.outreach; target jsonb; op text; eid uuid; cid uuid;
 settings jsonb:=generation_settings; existing boolean; info jsonb; items jsonb:='[]'; domains text[]:='{}';
 state text; item jsonb; active_period uuid; app_id uuid;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select from public.users where startup_id=sid and id=actor and role='owner' for share)
 then raise exception 'Denied' using errcode='42501'; end if;
 if request_id is null or development is null or selection is null or jsonb_typeof(generation_settings) is distinct from 'object'
 then raise exception 'Invalid generation request'; end if;
 select id into active_period from public.subscriptions where startup_id=sid and status in ('active','trialing')
    and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if regen then
   count_items:=1;
   select * into strict o from public.outreach where startup_id=sid and id=(selection->>'outreachId')::uuid for update;
   select * into strict r from public.outreach_draft_revisions where startup_id=sid and outreach_id=o.id
    and id=(selection->>'revisionId')::uuid and stage=0 for update;
   if selection<>jsonb_build_object('outreachId',o.id,'revisionId',r.id) or settings<>'{}' then raise exception 'Invalid regeneration'; end if;
   settings:=r.settings;
   select * into a from public.ai_business_applications x where x.startup_id=sid and x.kind='regenerate' and x.request_id=outreach_generation.request_id;
   existing:=found;
   if not existing and (o.status<>'draft' or r.approved_at is not null or exists(select from public.outreach_draft_revisions
      where outreach_id=o.id and stage=0 and revision>r.revision)) then raise exception 'Stale revision'; end if;
 else
   count_items:=jsonb_array_length(selection);
   if count_items not between 1 and 10 then raise exception 'Invalid batch'; end if;
   select * into b from public.outreach_batches where startup_id=sid and request_key=request_id::text for update;
   existing:=found;
   if existing and (b.user_id<>actor or b.settings<>settings or b.requested_count<>count_items) then raise exception 'Conflicting batch'; end if;
   if not existing and plans is not null then
     insert into public.outreach_batches(startup_id,user_id,request_key,requested_count,settings,status)
       values(sid,actor,request_id::text,count_items,settings,'generating') returning * into b;
   end if;
 end if;
 if plans is not null and jsonb_array_length(plans)<>count_items then raise exception 'Incomplete batch'; end if;
 for idx in 1..count_items loop
   if regen then
     eid:=o.evaluation_id; cid:=o.decision_maker_id;
     target:=selection||jsonb_build_object('requestId',request_id);
     op:='outreach-regenerate:'||o.id||':'||request_id;
   else
     chosen:=selection->(idx-1);
     eid:=(chosen->>'evaluationId')::uuid; cid:=(chosen->>'contactId')::uuid;
     if chosen is distinct from jsonb_build_object('evaluationId',eid,'contactId',cid) then raise exception 'Invalid selection'; end if;
     target:=chosen||jsonb_build_object('batchId',b.id,'itemIndex',idx);
     if existing then
       select * into strict a from public.ai_business_applications where startup_id=sid and batch_id=b.id and item_index=idx and kind='initial';
     end if;
   end if;
   state:='generate'; info:=null;
   if existing then
     if a.founder_id<>actor or a.evaluation_id is distinct from eid or a.contact_id is distinct from cid or a.settings<>settings
       or a.development<>development or (regen and (a.outreach_id<>o.id or a.source_revision_id<>r.id))
     then raise exception 'Conflicting generation request' using errcode='23514'; end if;
     op:=a.operation_key;
     if a.state='applied' then
       select jsonb_build_object('id',d.outreach_id,'revisionId',d.id,'status','draft') into strict item
          from public.outreach_draft_revisions d where d.id=a.effect_revision_id and d.startup_id=sid;
       items:=items||jsonb_build_array(item);
       continue;
     end if;
     if a.state='bound' then
       select * into strict u from public.usage_events where id=a.execution_id and startup_id=sid and user_id=actor;
       state:=case when u.outcome='confirmed' then 'recover' when u.outcome='failed' then 'generation_failed'
         when u.ai_dispatched_at is not null or u.outcome='uncertain' then 'pending' else 'generate' end;
     end if;
   end if;
   if state in ('generate','recover') then
     begin
       if active_period is null then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
       if state='generate' then info:=public.outreach_input(sid,actor,eid,cid,settings,development); end if;
       if existing and public.ai_application_source(a) is distinct from a.source_hash then raise exception 'Stale target'; end if;
     exception when no_data_found or invalid_parameter_value or raise_exception then
       if not existing then raise; end if;
       state:='blocked'; info:=null;
     end;
   end if;
   if state='generate' then
     if info->>'domain'=any(domains) then raise exception 'Duplicate domain'; end if;
     domains:=array_append(domains,info->>'domain');
     if not regen then op:='outreach:'||b.id||':'||(info->>'prospectId'); end if;
     if not existing and plans is not null then
       plan:=plans->(idx-1);
       if plan->'input' is distinct from info then raise exception 'Changed input'; end if;
       app_id:=public.prepare_ai_application(sid,actor,op,case when regen then 'regenerate' else 'initial' end,
         'outreach.generate','1',plan->>'model',plan->>'requestHash',target,settings,development);
       select * into strict a from public.ai_business_applications where id=app_id;
     end if;
   end if;
   items:=items||jsonb_build_array(jsonb_build_object('applicationId',a.id,'executionId',a.execution_id::text,
     'recoveryPeriod',case when state='recover' and u.subscription_id<>active_period then active_period end,
     'status',state,'input',info,'target',target,'operationKey',op,'evaluationId',eid));
 end loop;
 if existing and not regen and b.status='generating' then perform public.refresh_initial_batch(b.id); end if;
 return jsonb_build_object('batchId',b.id,'registered',existing or plans is not null,'items',items);
end $$;
revoke all on function public.outreach_generation(uuid,uuid,uuid,jsonb,jsonb,boolean,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.outreach_generation(uuid,uuid,uuid,jsonb,jsonb,boolean,jsonb) to service_role;

-- No caller-supplied draft content. The bound execution and live authorized
-- source determine the entire revision. Only review can approve it.
create function public.apply_outreach_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,
 recovery_period uuid default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; op text; expires timestamptz;
 input jsonb; payload jsonb; subj text; content text; addr text; link text; oid uuid; rid uuid; n int;
begin
 select operation_key into strict op from public.ai_business_applications where id=application_id
   and startup_id=sid and founder_id=actor and kind in ('initial','regenerate');
 u:=public.lock_ai_execution(sid,actor,op);
 select * into strict a from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor for update;
 if execution_id is null or u.id is distinct from execution_id or a.execution_id is distinct from execution_id
    or u.outcome is distinct from 'confirmed' or u.runtime_ai->>'provider' is distinct from 'ollama'
    or not exists(select from public.startups where id=sid and status='active')
 then raise exception 'Invalid draft execution' using errcode='42501'; end if;
 if a.state='applied' then
   select outreach_id into strict oid from public.outreach_draft_revisions where startup_id=sid and id=a.effect_revision_id;
   return jsonb_build_object('id',oid,'revisionId',a.effect_revision_id,'status','draft');
 end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
    and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if a.kind='initial' then
   perform 1 from public.outreach_batches where id=a.batch_id and startup_id=sid and user_id=actor for update;
 else
   perform 1 from public.outreach where id=a.outreach_id and startup_id=sid for update;
 end if;
 if not found or a.state<>'bound' or public.ai_application_source(a) is distinct from a.source_hash
 then raise exception 'Stale draft target'; end if;
 input:=public.outreach_input(sid,actor,a.evaluation_id,a.contact_id,a.settings,a.development);
 payload:=public.retrieve_ai_execution_result(sid,actor,op,u.id,a.workflow,a.prompt_version,a.model,a.request_hash)->'result';
 subj:=payload->>'subject'; content:=payload->>'body'; addr:=input->>'recipient'; link:=input#>>'{context,bookingUrl}';
 if (jsonb_typeof(payload)='object' and payload ?& array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']
    and payload-array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']='{}'
    and jsonb_typeof(payload->'subject')='string' and length(subj)<=200 and subj~'[^[:space:]]'
    and subj!~'[[:cntrl:]]' and subj!~*'^[[:space:]]*(re|fw|fwd):'
    and jsonb_typeof(payload->'body')='string' and length(content)<=20000 and content~'[^[:space:]]'
    and jsonb_typeof(payload->'personalizationReason')='string' and length(payload->>'personalizationReason')<=20000
    and payload->>'personalizationReason'~'[^[:space:]]'
    and payload->>'callToAction'=a.settings->>'callToAction' and payload->>'callToAction' in ('reply','booking','discovery_conversation')
    and jsonb_typeof(payload->'warnings')='array' and jsonb_array_length(payload->'warnings')<=10
    and not exists(select from jsonb_array_elements(payload->'warnings') x where jsonb_typeof(x)<>'string'
       or length(x#>>'{}')>20000 or x#>>'{}'!~'[^[:space:]]')
    and jsonb_typeof(payload->'evidenceReferences')='array' and jsonb_array_length(payload->'evidenceReferences')<=20
    and not exists(select from jsonb_array_elements(payload->'evidenceReferences') x where jsonb_typeof(x)<>'string'
       or not ((input#>'{context,evidence}') ? (x#>>'{}')))
    and not exists(select from regexp_matches(content,'https?://[^[:space:]]+','gi') x where x[1] is distinct from link)
    and (link is null or strpos(content,link)>0)) is not true
 then raise exception 'Invalid stored draft'; end if;

 if a.kind='initial' then
   n:=1;
   insert into public.outreach(startup_id,prospect_id,decision_maker_id,evaluation_id,batch_id,subject,body,status,
     draft_provider,draft_model,draft_generated_at)
   values(sid,a.prospect_id,a.contact_id,a.evaluation_id,a.batch_id,subj,content,'draft',
     u.runtime_ai->>'provider',a.model,clock_timestamp()) returning id into oid;
 else
   oid:=a.outreach_id;
   select revision+1 into strict n from public.outreach_draft_revisions where id=a.source_revision_id
     and startup_id=sid and outreach_id=oid and stage=0 and approved_at is null for update;
   update public.outreach set subject=subj,body=content,draft_provider=u.runtime_ai->>'provider',
     draft_model=a.model,draft_generated_at=clock_timestamp() where startup_id=sid and id=oid and status='draft' and approved_at is null;
   if not found then raise exception 'Stale draft'; end if;
 end if;
 insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,recipient,subject,body,content_hash,context_snapshot,settings)
 values(sid,oid,0,n,addr,subj,content,encode(sha256(convert_to(jsonb_build_array(addr,subj,content)::text,'UTF8')),'hex'),
   jsonb_build_object('evaluation',a.evaluation_id,'icpRevision',a.icp_revision,'domain',input->>'domain',
      'promptVersion',a.prompt_version,'review',payload-array['subject','body'],'operation',op),a.settings)
 returning id into rid;
 update public.ai_business_applications set effect_revision_id=rid,state='applied',applied_at=clock_timestamp()
   where id=a.id and state='bound';
 if not found then raise exception 'Conflicting application'; end if;
 if a.kind='initial' then perform public.refresh_initial_batch(a.batch_id); end if;
 if expires<=clock_timestamp() then raise exception 'Expired draft authorization'; end if;
 return jsonb_build_object('id',oid,'revisionId',rid,'status','draft');
end $$;
revoke all on function public.apply_outreach_application(uuid,uuid,uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.apply_outreach_application(uuid,uuid,uuid,bigint,uuid) to service_role;

-- P06. Keep ordinary queue scheduling and observed stops available to workers.
-- Only the review RPC and application transaction may publish content or authority.
revoke truncate,trigger,delete on public.followup_sequences from public,anon,authenticated,service_role;
create function public.guard_followup_state() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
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
revoke all on function public.guard_followup_state() from public,anon,authenticated,service_role;
create trigger guard_followup_state before insert or update on public.followup_sequences
 for each row execute function public.guard_followup_state();

create or replace function public.followup_action(sid uuid,actor uuid,seq uuid,action text,payload jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare s public.followup_sequences; m public.mail_messages; d public.outreach_draft_revisions; content text; result text;
begin
 perform 1 from public.startups where id=sid and status='active' for update;
 if not found or not exists(select from public.users where startup_id=sid and id=actor and role='owner' for share) then raise exception 'Denied'; end if;
 select * into strict s from public.followup_sequences where startup_id=sid and id=seq for update;
 if s.stage is distinct from (payload->>'stage')::integer or s.revision_id is distinct from (payload->>'revisionId')::uuid
  or s.status not in ('new','waiting','due','paused') or s.lease_until>clock_timestamp() then return 'blocked'; end if;
 if action in ('pause','cancel') then
  if s.send_revision is not null and public.email_accounting(sid,actor,s.send_revision,'cancel')<>'settled' then return 'blocked'; end if;
  update public.followup_sequences set status=case action when 'pause' then 'paused' else 'cancelled' end,
    approved=false,send_revision=null,revision_id=case when action='pause' then revision_id end,lease_id=null,lease_until=null where id=seq;
  return action;
 end if;
 if action='resume' and s.status='paused' then
  -- Older pauses discarded the pointer. Never reuse an approval or a send reservation.
  select * into d from public.outreach_draft_revisions where startup_id=sid and outreach_id=s.outreach_id
    and stage=s.stage order by revision desc limit 1 for update;
  if d.approved_at is not null then
   insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot,settings)
    values(sid,s.outreach_id,s.stage,d.revision+1,d.subject,d.recipient,d.body,d.content_hash,
      jsonb_build_object('original',s.original_id,'resumedFrom',d.id),d.settings) returning * into d;
  end if;
  update public.followup_sequences set status='waiting',approved=false,send_revision=null,revision_id=d.id,
   first_body=case when stage=1 then coalesce(d.body,'') else first_body end,
   final_body=case when stage=2 then coalesce(d.body,'') else final_body end,next_at=greatest(next_at,clock_timestamp()),retry_at=null where id=seq;
  return action;
 end if;
 if s.stage>2 or s.status<>'due' or s.send_revision is not null or s.sync_blocked then return 'blocked'; end if;
 select * into strict m from public.mail_messages where id=s.original_id and startup_id=sid and submission='SUBMITTED';
 if action='generate' or payload->>'operationKey' is not null then raise exception 'Managed AI application required' using errcode='42501'; end if;
 if action='edit' then
  content:=trim(payload->>'body');
  if coalesce(length(content),0) not between 1 and 10000 then return 'blocked'; end if;
  insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot)
   select sid,s.outreach_id,s.stage,coalesce(max(revision),0)+1,m.subject,m.recipient,content,
    encode(sha256(convert_to(jsonb_build_array(m.subject,m.recipient,content)::text,'UTF8')),'hex'),
    jsonb_build_object('original',m.id,'operation',payload->>'operationKey')
   from public.outreach_draft_revisions where outreach_id=s.outreach_id and stage=s.stage returning * into d;
  update public.followup_sequences set revision_id=d.id,approved=false,first_body=case when stage=1 then content else first_body end,
   final_body=case when stage=2 then content else final_body end where id=seq;
  return action;
 end if;
 if s.revision_id is null or not exists(select from public.outreach_draft_revisions r
   where r.startup_id=sid and r.id=s.revision_id and r.outreach_id=s.outreach_id and r.stage=s.stage
     and r.body=case when s.stage=1 then s.first_body else s.final_body end
     and r.recipient=m.recipient and r.subject=m.subject
     and not exists(select from public.outreach_draft_revisions x where x.outreach_id=s.outreach_id
      and x.stage=s.stage and x.revision>r.revision) for share) then return 'blocked'; end if;
 if action='approve' and not s.approved then
  update public.outreach_draft_revisions set approved_by=actor,approved_at=clock_timestamp()
   where id=s.revision_id and stage=s.stage and outreach_id=s.outreach_id and approved_at is null;
  if not found then return 'blocked'; end if;
  update public.followup_sequences set approved=true where id=seq;
  return action;
 end if;
 if action='send' and s.approved and payload->'confirm'='true'::jsonb then
  result:=public.email_accounting(sid,actor,s.revision_id,'reserve',payload);
  if result<>'reserved' then return result; end if;
  update public.followup_sequences set send_revision=revision_id,next_at=clock_timestamp(),retry_at=null where id=seq;
  return action;
 end if;
 return 'blocked';
end $$;

revoke all on function public.followup_action(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.followup_action(uuid,uuid,uuid,text,jsonb) to service_role;

-- P05: exact request lookup, including committed historical effects. No provider needed for recovery.
create function public.followup_generation(sid uuid,actor uuid,seq uuid,stage_no integer,revision_id uuid,request_id uuid,development boolean,plan jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; target jsonb; op text; info jsonb; period uuid; state text; app uuid;
begin
 if request_id is null or stage_no is null or stage_no not in (1,2) or development is null then raise exception 'Invalid follow-up request'; end if;
 op:='followup-draft:'||seq||':'||request_id;
 u:=public.lock_ai_execution(sid,actor,op);
 if not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied'; end if;
 target:=jsonb_build_object('sequenceId',seq,'stage',stage_no,'revisionId',revision_id,'requestId',request_id);
 select * into a from public.ai_business_applications x where x.startup_id=sid and x.kind='followup' and x.request_id=followup_generation.request_id for update;
 if found then
   if a.founder_id<>actor or a.operation_key<>op or a.stage<>stage_no or a.source_revision_id is distinct from revision_id or a.development<>development then raise exception 'Conflicting follow-up request'; end if;
   if a.state='applied' then return jsonb_build_object('status','applied','revisionId',a.effect_revision_id); end if;
   if a.state='bound' and u.outcome='failed' then return jsonb_build_object('status','failed'); end if;
   if a.state='bound' and u.outcome<>'confirmed' and (u.ai_dispatched_at is not null or u.outcome='uncertain') then return jsonb_build_object('status','pending'); end if;
 else
   if u.id is not null then raise exception 'Unbound execution'; end if;
   a.startup_id:=sid; a.founder_id:=actor; a.kind:='followup'; a.sequence_id:=seq; a.stage:=stage_no; a.source_revision_id:=revision_id;
   a.settings:='{"callToAction":"reply"}';
   select s.outreach_id,s.original_id,o.prospect_id into strict a.outreach_id,a.original_id,a.prospect_id
      from public.followup_sequences s join public.outreach o on o.id=s.outreach_id and o.startup_id=s.startup_id where s.id=seq and s.startup_id=sid;
 end if;
 select id into period from public.subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 if a.id is not null and public.ai_application_source(a) is distinct from a.source_hash then raise exception 'Stale follow-up' using errcode='P5038'; end if;
 perform public.ai_application_source(a);
 if u.outcome='confirmed' then return jsonb_build_object('status','recover','applicationId',a.id,'executionId',u.id::text,'recoveryPeriod',case when u.subscription_id<>period then period end); end if;
 info:=public.followup_input(a);
 if a.id is null and plan is not null then
   if plan->'input' is distinct from info then raise exception 'Changed follow-up input'; end if;
   app:=public.prepare_ai_application(sid,actor,op,'followup','outreach.generate','1',plan->>'model',plan->>'requestHash',target,a.settings,development);
 else app:=a.id; end if;
 return jsonb_build_object('status','generate','applicationId',app,'operationKey',op,'target',target,'input',info);
end $$;
revoke all on function public.followup_generation(uuid,uuid,uuid,integer,uuid,uuid,boolean,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.followup_generation(uuid,uuid,uuid,integer,uuid,uuid,boolean,jsonb) to service_role;

-- UTF-16 code units and ECMAScript whitespace, independent of database locale.
create function public.followup_text(v text,max_units integer,header boolean default false) returns boolean
language sql immutable strict security invoker set search_path=pg_catalog,pg_temp as $$
 select length(v)+length(regexp_replace(v collate "C",U&'[\0001-\FFFF]','','g'))<=max_units
 and v collate "C" ~ U&'[^\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
 and v collate "C" !~ U&'[\0001-\0008\000B\000C\000E-\001F\007F-\009F]'
 and (not header or (v collate "C" !~ U&'[\0009\000A\000D\2028\2029]'
   and v collate "C" !~* U&'^[\0020\00A0\1680\2000-\200A\202F\205F\3000\FEFF]*(re|fw|fwd):'))
$$;
create function public.valid_followup_result(payload jsonb) returns boolean
language plpgsql immutable security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if jsonb_typeof(payload) is distinct from 'object' or jsonb_typeof(payload->'warnings') is distinct from 'array'
   or jsonb_typeof(payload->'evidenceReferences') is distinct from 'array' then return false; end if;
 return (payload ?& array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']
   and payload-array['subject','body','personalizationReason','evidenceReferences','callToAction','warnings']='{}'
   and jsonb_typeof(payload->'body')='string' and public.followup_text(payload->>'body',10000)
   and jsonb_typeof(payload->'subject')='string' and public.followup_text(payload->>'subject',200,true)
   and jsonb_typeof(payload->'personalizationReason')='string' and public.followup_text(payload->>'personalizationReason',20000)
   and jsonb_array_length(payload->'warnings')<=10
   and not exists(select from jsonb_array_elements(payload->'warnings') x where jsonb_typeof(x)<>'string' or not public.followup_text(x#>>'{}',20000))
   and payload->>'callToAction'='reply' and (payload->>'body') collate "C" !~*'https?://'
   and jsonb_array_length(payload->'evidenceReferences')<=20
   and not exists(select from jsonb_array_elements(payload->'evidenceReferences') x where x <> '"company"'::jsonb)) is true;
end $$;
revoke all on function public.followup_text(text,integer,boolean),public.valid_followup_result(jsonb) from public,anon,authenticated,service_role;

create function public.apply_followup_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,recovery_period uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; op text; s public.followup_sequences; m public.mail_messages; payload jsonb; content text; rid uuid; expires timestamptz;
begin
 select operation_key into strict op from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor and kind='followup';
 u:=public.lock_ai_execution(sid,actor,op);
 select * into strict a from public.ai_business_applications where id=application_id for update;
 if execution_id is null or a.execution_id is distinct from execution_id or u.id is distinct from execution_id or u.outcome is distinct from 'confirmed'
   or u.runtime_ai->>'provider' is distinct from 'ollama' or not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
 if a.state='applied' then return jsonb_build_object('status','applied','revisionId',a.effect_revision_id); end if;
 select ends_at into expires from public.subscriptions where startup_id=sid and id=coalesce(recovery_period,u.subscription_id)
   and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into strict s from public.followup_sequences where id=a.sequence_id and startup_id=sid for update;
 if a.state<>'bound' or public.ai_application_source(a) is distinct from a.source_hash then raise exception 'Stale follow-up' using errcode='P5038'; end if;
 select * into strict m from public.mail_messages where id=a.original_id and startup_id=sid;
 payload:=public.retrieve_ai_execution_result(sid,actor,op,u.id,a.workflow,a.prompt_version,a.model,a.request_hash)->'result';
 content:=payload->>'body';
 if not public.valid_followup_result(payload) then raise exception 'Invalid stored follow-up'; end if;
 insert into public.outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot,settings)
 select sid,a.outreach_id,a.stage,coalesce(max(revision),0)+1,m.subject,m.recipient,content,
   encode(sha256(convert_to(jsonb_build_array(m.subject,m.recipient,content)::text,'UTF8')),'hex'),
   jsonb_build_object('original',m.id,'operation',op),a.settings from public.outreach_draft_revisions where outreach_id=a.outreach_id and stage=a.stage returning id into rid;
 update public.followup_sequences set revision_id=rid,approved=false,first_body=case when stage=1 then content else first_body end,
   final_body=case when stage=2 then content else final_body end where id=s.id;
 update public.ai_business_applications set state='applied',effect_revision_id=rid,applied_at=clock_timestamp() where id=a.id and state='bound';
 if not found or expires<=clock_timestamp() then raise exception 'Expired or conflicting follow-up'; end if;
 return jsonb_build_object('status','applied','revisionId',rid);
end $$;
revoke all on function public.apply_followup_application(uuid,uuid,uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.apply_followup_application(uuid,uuid,uuid,bigint,uuid) to service_role;

create or replace function public.bluecode_schema_version() returns integer
 language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 38 $$;
commit;
