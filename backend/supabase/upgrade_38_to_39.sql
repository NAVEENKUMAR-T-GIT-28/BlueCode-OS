-- BC03 C/E. No paid model, tariff or exchange rate is enabled at installation.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 38 then raise exception 'Expected schema 38'; end if; end $$;

-- Operator-only, immutable tariff versions. Context bound must cover the entire
-- provider input including framing and schema. No plan token quotas.
create table public.ai_rate_cards(
 version text primary key check(btrim(version)<>''),
 model text not null check(btrim(model)<>''),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 input_rate numeric not null, cached_rate numeric not null, output_rate numeric not null,
 fx numeric not null, fx_source text not null check(btrim(fx_source)<>''),
 valid_from timestamptz not null, valid_until timestamptz not null,
 input_bound bigint not null, output_bound bigint not null,
 settlement text not null check(settlement in ('ceil_paise','exact_paise')),
 check(valid_from<valid_until and isfinite(valid_from) and isfinite(valid_until)),
 check(input_bound>0 and output_bound>0 and input_bound::numeric+output_bound<=9007199254740991),
 check(input_rate>0 and cached_rate>=0 and output_rate>0 and fx>0 and (currency<>'INR' or fx=1)
    and greatest(input_rate,cached_rate,output_rate,fx)<'Infinity'::numeric
    and greatest(scale(input_rate),scale(cached_rate),scale(output_rate),scale(fx))<=100)
);
alter table public.ai_rate_cards enable row level security;
revoke all on public.ai_rate_cards from public,anon,authenticated,service_role;
create function public.retain_ai_rate() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin raise exception 'Create a new pricing version'; end $$;
revoke all on function public.retain_ai_rate() from public,anon,authenticated,service_role;
create trigger retain_ai_rate before update or delete or truncate on public.ai_rate_cards
 for each statement execute function public.retain_ai_rate();

alter table public.usage_events drop constraint ai_ownership_shape,
 add constraint ai_ownership_shape check (
   (ai_request_hash is null and ai_claim_hash is null and ai_trace_id is null
    and ai_claimed_at is null and ai_dispatched_at is null)
   or (allowance_category='ai' and user_id is not null and runtime_ai is not null
       and (runtime_ai->>'provider'='ollama' or (runtime_ai->>'provider'='openai' and runtime_ai->'pricing' ? 'version')) and runtime_ai ?& array['workflow','promptVersion','model']
       and ai_request_hash ~ '^[0-9a-f]{64}$' and octet_length(ai_claim_hash)=32
       and ai_trace_id ~ '^[0-9a-f]{32}$' and ai_claimed_at is not null
       and ((ai_dispatched_at is null and outcome in ('pending','failed'))
            or ai_dispatched_at>=ai_claimed_at)) is true
 );
create or replace function public.reserve_priced_ai(sid uuid, actor uuid, op text, workflow text, version text, model text, card public.ai_rate_cards) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result text;
begin
 if workflow is null or workflow not in ('intelligence.icp_fit','outreach.generate') or version is null or length(version) not between 1 and 64 or model is null or length(model) not between 1 and 100 then raise exception 'Invalid AI metadata' using errcode='22023'; end if;
 -- Recheck under the same workspace lock immediately before reserving fit usage.
 if workflow='intelligence.icp_fit' then
   perform 1 from startups where id=sid for update;
   perform 1 from prospect_evaluations e join icps i on i.startup_id=e.startup_id and i.id=e.icp_id
    where e.startup_id=sid and e.id=substring(op from 5)::uuid and op='fit:'||e.id::text
      and e.status='fit_processing' and e.request_key is not null and (e.discovery_job_id is null or exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and e.request_key=j.lease_token::text||':'||e.prospect_id
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain))))
      and e.prompt_version=version and e.mode='icp_fit_only'
      and e.criteria_snapshot->'mappingBlockedReason'='null'::jsonb
      and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is not null
      and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    for share of i,e;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 result:=reserve_allowance(sid,actor,op,'ai',0,ceil((greatest(card.input_rate,card.cached_rate)*card.input_bound+card.output_rate*card.output_bound)*card.fx*0.0001)/100);
 if result='reserved' then
 update usage_events set runtime_ai=jsonb_build_object('workflow',workflow,'promptVersion',version,'provider','openai','model',model,'pricing',to_jsonb(card)) where startup_id=sid and operation_key=op;
 end if;
 return result;
end $$;
revoke all on function public.reserve_priced_ai(uuid,uuid,text,text,text,text,public.ai_rate_cards) from public,anon,authenticated,service_role;
create or replace function public.claim_ai_execution(sid uuid,actor uuid,op text,workflow text,version text,
 model text,request_hash text,trace_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; result text; token uuid; state text;
begin
 if request_hash is null or request_hash !~ '^[0-9a-f]{64}$' or trace_id is null
    or trace_id !~ '^[0-9a-f]{32}$' then raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is not null then
   if e.runtime_ai->>'provider'='openai' then return jsonb_build_object('status','incompatible'); end if;
   -- Missing dispatch evidence on a historical row is not evidence of non-dispatch.
   if e.ai_request_hash is null then
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state','legacy','outcome',e.outcome);
   end if;
   if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
       is distinct from (request_hash,workflow,version,model) then
     return jsonb_build_object('status','incompatible');
   end if;
   if e.outcome<>'pending' or e.ai_dispatched_at is not null
      or e.ai_claimed_at+interval '60 seconds'>clock_timestamp() then
     state:=case when e.outcome<>'pending' then e.outcome
                 when e.ai_dispatched_at is not null then 'dispatching' else 'claimed' end;
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state',state,'outcome',e.outcome);
   end if;
   result:=public.ai_dispatch_denial(e);
   if result is not null then
     perform public.settle_allowance(sid,actor,op,'failed',0,0);
     return jsonb_build_object('status',result);
   end if;
 else
   result:=public.reserve_ai_execution(sid,actor,op,workflow,version,model);
   if result<>'reserved' then return jsonb_build_object('status',result); end if;
   select * into strict e from public.usage_events where startup_id=sid and user_id=actor and operation_key=op for update;
 end if;
 token:=gen_random_uuid();
 update public.usage_events set ai_request_hash=request_hash,ai_trace_id=trace_id,
   ai_claim_hash=sha256(uuid_send(token)),ai_claimed_at=clock_timestamp() where id=e.id;
 return jsonb_build_object('status','claimed','executionId',e.id::text,'token',token);
end $$;
create or replace function public.claim_priced_ai_execution(sid uuid,actor uuid,op text,workflow text,version text,
 model text,request_hash text,trace_id text,price_version text,input_limit bigint,output_limit bigint) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare card public.ai_rate_cards; e public.usage_events; result text; token uuid; state text;
begin
 if request_hash is null or request_hash !~ '^[0-9a-f]{64}$' or trace_id is null
    or trace_id !~ '^[0-9a-f]{32}$' then raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 select * into card from public.ai_rate_cards c where c.version=price_version and c.model=claim_priced_ai_execution.model
    and c.input_bound=input_limit and c.output_bound=output_limit;
 if not found then return jsonb_build_object('status','unpriced'); end if;
 if e.id is not null then
   if e.runtime_ai->>'provider' is distinct from 'openai' or e.runtime_ai#>>'{pricing,version}' is distinct from price_version
   then return jsonb_build_object('status','incompatible'); end if;
   -- Missing dispatch evidence on a historical row is not evidence of non-dispatch.
   if e.ai_request_hash is null then
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state','legacy','outcome',e.outcome);
   end if;
   if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
       is distinct from (request_hash,workflow,version,model) then
     return jsonb_build_object('status','incompatible');
   end if;
   if e.outcome<>'pending' or e.ai_dispatched_at is not null
      or e.ai_claimed_at+interval '60 seconds'>clock_timestamp() then
     state:=case when e.outcome<>'pending' then e.outcome
                 when e.ai_dispatched_at is not null then 'dispatching' else 'claimed' end;
     return jsonb_build_object('status','duplicate','executionId',e.id::text,'state',state,'outcome',e.outcome);
   end if;
   result:=public.ai_dispatch_denial(e);
   if result is not null then
     perform public.settle_allowance(sid,actor,op,'failed',0,0);
     return jsonb_build_object('status',result);
   end if;
 else
   if clock_timestamp()<card.valid_from or clock_timestamp()>=card.valid_until then return jsonb_build_object('status','unpriced'); end if;
   result:=public.reserve_priced_ai(sid,actor,op,workflow,version,model,card);
   if result<>'reserved' then return jsonb_build_object('status',result); end if;
   select * into strict e from public.usage_events where startup_id=sid and user_id=actor and operation_key=op for update;
 end if;
 token:=gen_random_uuid();
 update public.usage_events set ai_request_hash=request_hash,ai_trace_id=trace_id,
   ai_claim_hash=sha256(uuid_send(token)),ai_claimed_at=clock_timestamp() where id=e.id;
 return jsonb_build_object('status','claimed','executionId',e.id::text,'token',token);
end $$;
revoke all on function public.claim_priced_ai_execution(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint) from public,anon,authenticated;
grant execute on function public.claim_priced_ai_execution(uuid,uuid,text,text,text,text,text,text,text,bigint,bigint) to service_role;
create or replace function public.ai_dispatch_denial(e public.usage_events) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare sub public.subscriptions; t timestamptz;
begin
 select * into sub from public.subscriptions where startup_id=e.startup_id and id=e.subscription_id for share;
 t:=clock_timestamp();
 if e.runtime_ai->>'provider'='openai' and not exists(select from public.ai_rate_cards c
   where c.version=e.runtime_ai#>>'{pricing,version}' and c.valid_from<=t and c.valid_until>t)
 then return 'SERVICE_LIMIT_REACHED'; end if;
 if not found or sub.status not in ('trialing','active') or sub.started_at>t or sub.ends_at is null or sub.ends_at<=t
    or not exists(select from public.startups where id=e.startup_id and status='active') then
   return 'SUBSCRIPTION_REQUIRED';
 end if;
 if (select count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)>0
     or coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0))
                          else cost_inr end),0) > (select api_cost_cap_inr from public.plans where code=sub.plan_code)
     from public.usage_events where startup_id=e.startup_id and subscription_id=e.subscription_id) then
   return 'SERVICE_LIMIT_REACHED';
 end if;
 return null;
end $$;
create or replace function public.settle_ai_execution(sid uuid, actor uuid, op text, final_state text, receipt jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e usage_events; paid boolean; tariff public.ai_rate_cards;
 actual numeric:=0; exact_inr numeric; cached numeric; inputs numeric; outputs numeric; fields text[]:=array['inputTokens','outputTokens','totalTokens','latencyMs']; result text; field text; v numeric;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into strict e from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and runtime_ai is not null for update;
 paid:=e.runtime_ai->>'provider'='openai';
 if paid then fields:=array_append(fields,'cachedInputTokens'); end if;
 if final_state is null or final_state not in ('confirmed','failed','uncertain') or jsonb_typeof(receipt) is distinct from 'object' or not receipt ?& fields or receipt-fields <> '{}'::jsonb then raise exception 'Invalid AI receipt' using errcode='22023'; end if;
 foreach field in array fields loop
 if jsonb_typeof(receipt->field) not in ('number','null') then raise exception 'Invalid AI receipt'; end if;
 v:=(receipt->>field)::numeric;
 if v<0 or v>9007199254740991 or (field<>'latencyMs' and v<>trunc(v)) then raise exception 'Invalid AI receipt'; end if;
 end loop;
 if (receipt->>'totalTokens')::numeric is distinct from ((receipt->>'inputTokens')::numeric+(receipt->>'outputTokens')::numeric) then raise exception 'Invalid token total'; end if;
 if paid then
   select * into strict tariff from public.ai_rate_cards c where c.version=e.runtime_ai#>>'{pricing,version}';
   inputs:=(receipt->>'inputTokens')::numeric; outputs:=(receipt->>'outputTokens')::numeric;
   cached:=(receipt->>'cachedInputTokens')::numeric;
   if cached is not null and (inputs is null or cached>inputs) then raise exception 'Invalid cached subset'; end if;
   if inputs=0 or tariff.input_rate=tariff.cached_rate then cached:=coalesce(cached,0); end if;
   exact_inr:=((inputs-cached)*tariff.input_rate+cached*tariff.cached_rate+outputs*tariff.output_rate)*tariff.fx*0.000001;
   -- Keep exact evidence even for overruns or amounts outside BC07 precision.
   -- A null ledger cost prevents future reservations pending reconciliation.
   actual:=case when exact_inr<=99999999.99 then case
     when tariff.settlement='ceil_paise' then ceil(exact_inr*100)/100
     when exact_inr=trunc(exact_inr,2) then exact_inr end end;
   receipt:=receipt||jsonb_build_object('exactInr',exact_inr::text);
 end if;
 if e.outcome in ('confirmed','failed') and e.runtime_ai->'receipt' is distinct from receipt then raise exception 'Receipt already settled' using errcode='23514'; end if;
 -- A second report may fill missing measurements, never revise or erase evidence.
 if e.outcome='uncertain' then
   foreach field in array fields loop
     if e.runtime_ai->'receipt'->>field is not null and
        e.runtime_ai->'receipt'->field is distinct from receipt->field then
       raise exception 'Conflicting AI measurement' using errcode='23514';
     end if;
   end loop;
   if final_state='uncertain' and e.runtime_ai->'receipt'=receipt then return 'duplicate'; end if;
 end if;
 result:=settle_allowance(sid,actor,op,final_state,0,actual);
 if result='settled' then update usage_events set runtime_ai=runtime_ai||jsonb_build_object('receipt',receipt) where id=e.id; end if;
 return result;
end $$;
create or replace function public.retrieve_ai_execution_result(sid uuid,actor uuid,op text,execution_id bigint,
 workflow text,version text,model text,request_hash text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare e public.usage_events; payload jsonb;
begin
 if execution_id is null or execution_id<=0 or request_hash is null or request_hash !~ '^[0-9a-f]{64}$'
    or workflow is null or version is null or model is null or op is null then
   raise exception 'Invalid AI identity' using errcode='22023'; end if;
 e:=public.lock_ai_execution(sid,actor,op);
 if e.id is null then return jsonb_build_object('status','not_found'); end if;
 if e.id is distinct from execution_id then raise exception 'Denied' using errcode='42501'; end if;
 if e.ai_request_hash is null then return jsonb_build_object('status','historical'); end if;
 if (e.ai_request_hash,e.runtime_ai->>'workflow',e.runtime_ai->>'promptVersion',e.runtime_ai->>'model')
    is distinct from (request_hash,workflow,version,model) then
   raise exception 'Denied' using errcode='42501'; end if;
 if e.outcome='confirmed' then
   select r.result into payload from public.ai_execution_results r where r.execution_id=e.id;
   if not found then return jsonb_build_object('status','historical'); end if;
   return jsonb_build_object('status','completed','executionId',e.id::text,'result',payload,'receipt',(e.runtime_ai->'receipt')-'exactInr','traceId',e.ai_trace_id);
 end if;
 return jsonb_build_object('status',e.outcome);
end $$;
create or replace function public.apply_outreach_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,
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
    or u.outcome is distinct from 'confirmed' or coalesce(u.runtime_ai->>'provider','') not in ('ollama','openai')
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
create or replace function public.apply_followup_application(sid uuid,actor uuid,application_id uuid,execution_id bigint,recovery_period uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a public.ai_business_applications; u public.usage_events; op text; s public.followup_sequences; m public.mail_messages; payload jsonb; content text; rid uuid; expires timestamptz;
begin
 select operation_key into strict op from public.ai_business_applications where id=application_id and startup_id=sid and founder_id=actor and kind='followup';
 u:=public.lock_ai_execution(sid,actor,op);
 select * into strict a from public.ai_business_applications where id=application_id for update;
 if execution_id is null or a.execution_id is distinct from execution_id or u.id is distinct from execution_id or u.outcome is distinct from 'confirmed'
   or coalesce(u.runtime_ai->>'provider','') not in ('ollama','openai') or not exists(select from public.startups where id=sid and status='active') then raise exception 'Denied' using errcode='42501'; end if;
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
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker
 set search_path=pg_catalog,pg_temp as $$ select 39 $$;
commit;
