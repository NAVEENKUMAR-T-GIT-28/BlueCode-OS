-- KI-001: development-only Founder evidence recovery. No historical row updates.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 42 then raise exception 'Expected schema 42'; end if; end $$;
create or replace function public.reserve_fit_snapshot(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, req text, prior uuid, revision timestamptz, supplied text) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups; p prospects; i icps; eid uuid; snapshot jsonb; blocked text; offering text; context jsonb; classification text; observed jsonb;
 prev prospect_evaluations; ev jsonb; facts jsonb; origin uuid; replay prospect_evaluations;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into i from icps where id=iid and startup_id=sid
   and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'Invalid evaluation context'; end if;
 select * into p from prospects where id=pid and startup_id=sid and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 if not found or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) then raise exception 'Invalid evaluation context'; end if;
 if job is not null then
   select j.criteria_snapshot,d.company_type,d.observation into context,classification,observed
     from discovery_jobs j join discovery_items d on d.job_id=j.id
     where j.id=job and j.startup_id=sid and j.founder_id=actor and j.icp_id=iid
       and j.revision=i.approved_at and j.status='qualifying' and j.lease_until>clock_timestamp()
       and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
       and req=j.lease_token::text||':'||pid and d.prospect_id=pid
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) for share of j;
   if not found then raise exception 'Invalid evaluation context'; end if;
   p.industry:=observed->>'industry';
   p.location:=observed->>'location';
   p.company_size:=observed->>'size';
   p.description:=observed->>'description';
   w.product:=context->>'product';
   w.problem_solved:=context->>'problem';
 end if;
 if prior is not null then
   if job is not null or revision is distinct from i.approved_at or w.onboarding_completed_at is null
     or not exists(select from users where startup_id=sid and id=actor and role='owner' for share)
     or exists(select from hunter_suppressions where lower(domain)=lower(p.domain))
   then raise exception 'Invalid recovery context'; end if;
   ev:=p.ui->'founderCompanyEvidence';
   facts:=ev->'fields';
   if supplied is null or supplied::timestamptz is null or ev->>'suppliedAt' is distinct from supplied
      or ev->>'suppliedBy' is distinct from actor::text
      or ev->>'status' is distinct from 'founder_supplied_unverified'
      or coalesce(ev->>'sourceUrl','') !~ '^https://[^/@[:space:]]+(/|$)'
      or length(ev->>'sourceUrl')>2048 or jsonb_typeof(facts) is distinct from 'object'
      or facts='{}'::jsonb or exists(select from jsonb_each(facts) f
       where key not in ('industry','location','company_size','company_type','description')
       or jsonb_typeof(value)<>'string' or length(btrim(facts->>key)) not between 1 and case when key='description' then 1200 else 200 end)
   then raise exception 'Reload saved evidence'; end if;
   select * into prev from prospect_evaluations where id=prior and startup_id=sid and prospect_id=pid and icp_id=iid
    and status='insufficient_data' and mode='icp_fit_only' and completed_at is not null for share;
   if not found then raise exception 'Expected insufficient data'; end if;
   origin:=coalesce(prev.discovery_job_id,(prev.criteria_snapshot->>'originalJob')::uuid);
   if origin is not null then
     select d.observation,d.company_type into observed,classification from discovery_items d join discovery_jobs j on j.id=d.job_id and j.startup_id=d.startup_id
      where j.id=origin and j.startup_id=sid and j.icp_id=iid and j.founder_id=actor and d.prospect_id=pid
       and j.status in ('completed','partial') and j.pending_op is null and d.observation->>'domain'=lower(p.domain)
       and d.observed_at+interval '30 days'>clock_timestamp() for share of j,d;
     if not found then raise exception 'Observation unavailable'; end if;
     p.industry:=observed->>'industry'; p.location:=observed->>'location';
     p.company_size:=observed->>'size'; p.description:=observed->>'description';
   end if;
   -- Provider observations take precedence. Never use the ICP as evidence.
   p.industry:=coalesce(nullif(btrim(p.industry),''),facts->>'industry');
   p.location:=coalesce(nullif(btrim(p.location),''),facts->>'location');
   p.company_size:=coalesce(nullif(btrim(p.company_size),''),facts->>'company_size');
   p.description:=coalesce(nullif(btrim(p.description),''),facts->>'description');
   classification:=coalesce(nullif(btrim(classification),''),facts->>'company_type');
   if coalesce(i.company_size,'') not in ('1-10','11-50','51-200','201-500','501-1000','1001-5000','5001-10000','10001+')
    or coalesce(i.target_company_types,'') not in ('educational','educational institution','government agency','non profit','partnership','privately held','public company','self employed','self owned','sole proprietorship')
    then raise exception 'Unsupported fit restrictions'; end if;
 end if;
 if req is null or length(btrim(req)) not between 1 and 120 or length(req)>120 then raise exception 'Invalid request'; end if;
 if prior is null and exists(select 1 from prospect_evaluations where startup_id=sid and (request_key=req or (prospect_id=pid and icp_id=iid and icp_revision=i.approved_at and scoring_version='1' and prompt_version='1' and mode='icp_fit_only'))) then raise exception 'Duplicate evaluation'; end if;
 offering:=concat_ws(E'\n',nullif(btrim(w.product),''),nullif(btrim(w.problem_solved),''));
 if nullif(btrim(i.exclusions),'') is not null then blocked:='UNMAPPED_EXCLUSIONS';
 elsif nullif(btrim(w.product),'') is null or nullif(btrim(w.problem_solved),'') is null or length(offering)>600 then blocked:='INCOMPLETE_OFFERING';
 elsif cardinality(i.industries)>10 or exists(select 1 from unnest(i.industries) v where v is null or length(btrim(v)) not between 1 and 200) or length(coalesce(i.target_company_types,''))>200 or length(coalesce(p.description,''))>1200 then blocked:='UNMAPPED_EVIDENCE'; end if;
 snapshot:=jsonb_build_object('criteria',jsonb_build_object('industry',to_jsonb(i.industries),'geography',jsonb_build_array(btrim(i.geography)),'size',jsonb_build_array(btrim(i.company_size)),'type',case when nullif(btrim(i.target_company_types),'') is null then '[]'::jsonb else jsonb_build_array(btrim(i.target_company_types)) end),
 'company',jsonb_build_object('industry',nullif(btrim(p.industry),''),'geography',nullif(btrim(p.location),''),'size',nullif(btrim(p.company_size),''),'type',classification,'description',case when length(p.description)<=1200 then nullif(btrim(p.description),'') end),
 'offering',offering,'exclusions',jsonb_build_object('industry','[]'::jsonb,'geography','[]'::jsonb,'size','[]'::jsonb,'type','[]'::jsonb));
 if prior is not null then
   if blocked is not null then raise exception 'Invalid fit inputs: %',blocked; end if;
   if exists(select from jsonb_each(snapshot->'company') f where value='null'::jsonb or btrim(snapshot->'company'->>key)='')
    then raise exception 'Missing company facts'; end if;
   select * into replay from prospect_evaluations where startup_id=sid and request_key=req;
   if found then
     if replay.prospect_id<>pid or replay.icp_id<>iid or replay.icp_revision is distinct from revision
       or replay.criteria_snapshot->>'previousEvaluation' is distinct from prior::text
       or replay.criteria_snapshot->'founderEvidence' is distinct from ev
       then raise exception 'Request conflict'; end if;
     return jsonb_build_object('evaluationId',replay.id,'input',replay.criteria_snapshot-'mappingBlockedReason'-'founderEvidence'-'previousEvaluation'-'originalJob',
       'blockedReason',null,'existingStatus',replay.status);
   end if;
   if exists(select from prospect_evaluations a where a.startup_id=sid and a.prospect_id=pid and a.icp_id=iid and a.id<>prior
       and (a.status='fit_processing' or a.icp_revision=revision and (a.status<>'insufficient_data' or a.created_at>=prev.created_at)))
    or exists(select from prospect_evaluations a where a.startup_id=sid and a.prospect_id=pid and a.icp_id=iid and a.icp_revision=revision
      and a.criteria_snapshot @> snapshot)
    then raise exception 'Duplicate evaluation'; end if;
 end if;
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision)
 values(sid,pid,iid,job,snapshot||jsonb_build_object('mappingBlockedReason',blocked)||
 case when prior is null then '{}'::jsonb else jsonb_build_object('previousEvaluation',prior,'originalJob',origin,'founderEvidence',ev) end,'1','1','icp_fit_only','fit_processing',req,i.approved_at) returning id into eid;
 return jsonb_build_object('evaluationId',eid,'input',snapshot,'blockedReason',blocked);
end $$;
revoke all on function public.reserve_fit_snapshot(uuid,uuid,uuid,uuid,uuid,text,uuid,timestamptz,text) from public,anon,authenticated,service_role;
create or replace function public.reserve_fit_snapshot(sid uuid,actor uuid,pid uuid,iid uuid,job uuid,req text) returns jsonb
language sql security invoker set search_path=pg_catalog,public,pg_temp as $$
 select public.reserve_fit_snapshot(sid,actor,pid,iid,job,req,null,null,null)
$$;

create function public.begin_founder_fit(sid uuid,actor uuid,pid uuid,iid uuid,prior uuid,revision timestamptz,supplied text,development boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare k text;
begin
 if development is not true or prior is null or revision is null or supplied is null then raise exception 'Development only'; end if;
 k:='founder-fit:'||encode(sha256(convert_to(jsonb_build_array(actor,pid,iid,prior,extract(epoch from revision),supplied)::text,'UTF8')),'hex');
 return public.reserve_fit_snapshot(sid,actor,pid,iid,null,k,prior,revision,supplied);
end $$;
revoke all on function public.begin_founder_fit(uuid,uuid,uuid,uuid,uuid,timestamptz,text,boolean) from public,anon,authenticated;
grant execute on function public.begin_founder_fit(uuid,uuid,uuid,uuid,uuid,timestamptz,text,boolean) to service_role;
create or replace function public.ai_application_source(a public.ai_business_applications, recovery_token uuid default null) returns text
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
 if a.kind='fit' then
   perform public.lock_ai_domains(p.domain);
   if e.criteria_snapshot ? 'founderEvidence' and
     (p.ui->'founderCompanyEvidence' is distinct from e.criteria_snapshot->'founderEvidence'
      or e.criteria_snapshot#>>'{founderEvidence,suppliedBy}' is distinct from a.founder_id::text
      or (e.criteria_snapshot->>'originalJob' is not null and not exists(
       select from public.discovery_items d where d.startup_id=a.startup_id and d.prospect_id=p.id
       and d.job_id=(e.criteria_snapshot->>'originalJob')::uuid and d.observation->>'domain'=lower(p.domain)
       and d.observed_at+interval '30 days'>clock_timestamp())))
   then raise exception 'Stale Founder evidence'; end if;
 end if;
 t:=clock_timestamp();
 if (p.data_expires_at is not null and p.data_expires_at<=t)
    or exists(select from public.hunter_suppressions where lower(domain)=lower(p.domain))
    or (j.id is not null and (j.lease_until is null or j.lease_until<=t))
 then raise exception 'Invalid business context'; end if;
 return encode(sha256(convert_to(jsonb_build_array(source,p.domain,p.company)::text,'UTF8')),'hex');
exception when no_data_found or too_many_rows then raise exception 'Invalid business context' using errcode='22023';
end $$;
create or replace function public.read_discovery(sid uuid,actor uuid,options jsonb)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 with params as (
   select (options->>'icpId')::uuid iid,(options->>'prospectId')::uuid pid,
     (options->>'evaluationId')::uuid eid,coalesce(options->>'q','') term,
     least(100,greatest(1,(options->>'limit')::int)) size,greatest(1,(options->>'page')::int) page,
     options->>'view' kind
 ), candidates as (
   select p.id,coalesce(e.observation->>'company',p.company) company,p.domain,
    case when e.id is null then p.description else e.criteria_snapshot#>>'{company,description}' end description,
    case when e.id is null then p.industry else e.criteria_snapshot#>>'{company,industry}' end industry,
    case when e.id is null then p.location else e.criteria_snapshot#>>'{company,geography}' end location,
    case when e.id is null then p.company_size else e.criteria_snapshot#>>'{company,size}' end company_size,
    p.created_at,case when e.criteria_snapshot ? 'founderEvidence' then 'Founder supplied (unverified)' else coalesce(e.observation->>'source',p.source) end source,
    coalesce((e.criteria_snapshot#>>'{founderEvidence,suppliedAt}')::timestamptz,e.observed_at) observed_at,
    e.criteria_snapshot#>>'{founderEvidence,sourceUrl}' founder_source_url,
    e.criteria_snapshot->>'previousEvaluation' previous_evaluation_id,e.discovery_job_id,p.data_expires_at,
    e.contact_ids,e.preferred_id,e.target_roles,
    e.id evaluation_id,e.icp_id,e.icp_revision,e.mode,e.status,e.exact_fit_score,e.final_score,e.confidence,
    e.evidence,e.reason,e.components,e.qualification_blocked_reason,e.created_at evaluated_at,e.current_revision,
    e.company_type,e.issues,
    case when e.exact_fit_score is null then 'Unscored' when e.exact_fit_score>=90 then 'Hot'
      when e.exact_fit_score>=70 then 'High' when e.exact_fit_score>=50 then 'Medium' else 'Low' end priority
   from params x cross join prospects p
   left join lateral (
     select a.*,i.roles target_roles,d.observation,d.observed_at,d.contact_ids,d.preferred_id,coalesce(i.is_approved and i.updated_at=i.approved_at and i.approved_at=a.icp_revision,false) current_revision,
       a.criteria_snapshot#>>'{company,type}' company_type,d.issue issues
     from prospect_evaluations a join icps i on i.id=a.icp_id and i.startup_id=sid
     left join discovery_items d on d.job_id=coalesce(a.discovery_job_id,(a.criteria_snapshot->>'originalJob')::uuid)
       and d.startup_id=sid and d.prospect_id=p.id
     where a.startup_id=sid and a.prospect_id=p.id and (x.iid is null or a.icp_id=x.iid)
      and ((a.discovery_job_id is null and a.criteria_snapshot->>'originalJob' is null) or (d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>now()))
      and (x.kind<>'contacts' or exists(select from decision_makers m where m.id=any(d.contact_ids)
         and m.prospect_id=p.id and m.startup_id=sid and exists(select from unnest(i.roles) r where lower(btrim(r))=lower(btrim(m.position))) and (m.data_expires_at is null or m.data_expires_at>now())))
      and (x.eid is null or a.id=x.eid)
      and (x.kind not in ('leads','contacts') or (a.status='qualified' and a.qualification_blocked_reason is null
        and i.is_approved and i.updated_at=i.approved_at and i.approved_at=a.icp_revision
        and (a.mode='full' or (options->>'development')::boolean)))
     order by current_revision desc,a.created_at desc,a.id limit case when x.kind='history' then null else 1 end
   ) e on true
   where p.startup_id=sid and exists(select from users where id=actor and startup_id=sid)
     and (p.data_expires_at is null or p.data_expires_at>now())
     and not exists(select from hunter_suppressions where domain=lower(p.domain))
     and (x.pid is null or p.id=x.pid) and (x.iid is null or exists(select from prospect_icps where prospect_id=p.id and icp_id=x.iid and startup_id=sid))
     and (x.kind='prospects' or e.id is not null)
     and strpos(lower(concat_ws(' ',coalesce(e.observation->>'company',p.company),p.domain)),lower(x.term))>0
 ), filtered as (
   select * from candidates where (options->>'priority' is null or priority=options->>'priority')
    and (options->>'status' is null or status=options->>'status')
 ), page_rows as (
   select f.*,coalesce((select jsonb_agg(jsonb_build_object('type',s.signal_type,'description',s.description,'confidence',s.confidence) order by s.created_at desc) from prospect_signals s where s.startup_id=sid and s.prospect_id=f.id),'[]') signals,
    coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'email',m.email,'position',m.position,
    'confidence',m.confidence,'primary',coalesce(m.id=f.preferred_id,false),'verification',m.verification,'linkedin',m.linkedin_url)
    order by (m.id=f.preferred_id) desc,m.id) from decision_makers m where m.id=any(f.contact_ids) and m.startup_id=sid and m.prospect_id=f.id
    and exists(select from unnest(f.target_roles) r where lower(btrim(r))=lower(btrim(m.position)))
    and f.status='qualified' and f.current_revision and (f.mode='full' or (options->>'development')::boolean)
    and (m.data_expires_at is null or m.data_expires_at>now())),'[]') contacts
   from filtered f order by case when options->>'view'='history' then evaluated_at end desc,
     case when (options->>'development')::boolean or options->>'sort'='exactFit' then exact_fit_score else final_score end desc nulls last,
     case when options->>'sort'='exactFit' then id end,
     created_at desc,id,evaluation_id
   limit (select size from params) offset (select (page-1)*size from params)
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page_rows)-'target_roles'-'contact_ids'-'preferred_id' order by case when options->>'view'='history' then evaluated_at end desc, case when (options->>'development')::boolean or options->>'sort'='exactFit' then exact_fit_score else final_score end desc nulls last, case when options->>'sort'='exactFit' then id end, created_at desc,id,evaluation_id) from page_rows),'[]'),
  'total',(select count(*) from filtered),'page',x.page,'limit',x.size,
  'latestJob',(select discovery_progress(sid,actor,j.id) from discovery_jobs j where j.startup_id=sid and j.founder_id=actor
    and j.icp_id=x.iid order by j.created_at desc,j.id limit 1)) from params x
$$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 43 $$;
notify pgrst,'reload schema';
commit;
