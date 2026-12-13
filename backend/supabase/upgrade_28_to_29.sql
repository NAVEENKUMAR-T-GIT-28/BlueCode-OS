begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 28 then raise exception 'Expected schema 28'; end if; end $$;
create function public.outreach_revision(sid uuid, actor uuid, action text, payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 o outreach; r outreach_draft_revisions; target jsonb; person jsonb;
 subj text; content text; address text; op text; result text; host text;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select from users where id=actor and startup_id=sid and role='owner')
 then raise exception 'Denied' using errcode='42501'; end if;
 if action='create' then
  o.evaluation_id:=(payload->>'evaluation')::uuid;
  o.decision_maker_id:=(payload->>'contact')::uuid;
  o.batch_id:=(payload->>'batch')::uuid;
 else
  select * into r from outreach_draft_revisions where startup_id=sid and id=(payload->>'revisionId')::uuid for update;
  if not found or exists(select from outreach_draft_revisions where startup_id=sid and outreach_id=r.outreach_id and stage=r.stage and revision>r.revision)
   then raise exception 'Stale revision'; end if;
  select * into strict o from outreach where startup_id=sid and id=r.outreach_id for update;
  if o.status not in ('draft','approved','queued') then raise exception 'Immutable submission'; end if;
 end if;
 if action='revoke' then
  if o.status='queued' then
   result:=email_accounting(sid,actor,r.id,'cancel');
   if result<>'settled' then raise exception 'Already dispatched'; end if;
   delete from outreach_restrictions where startup_id=sid and outreach_id=o.id and state='reserved';
  elsif o.status<>'approved' then raise exception 'Approval required'; end if;
 elsif action='edit' and o.status<>'draft' then raise exception 'Revoke before editing';
 elsif action is null or action not in ('create','edit','approve','enqueue','check') then raise exception 'Unsupported action'; end if;
 if action<>'revoke' then
  target:=read_discovery(sid,actor,jsonb_build_object('view','contacts','evaluationId',o.evaluation_id,
   'development',coalesce((payload->>'development')::boolean,false),'limit',1,'page',1))#>'{items,0}';
  select value into person from jsonb_array_elements(target->'contacts') where value->>'id'=o.decision_maker_id::text;
  host:=lower(target->>'domain');
  address:=person->>'email';
  if host is null or host='' or address is null or address~'[[:space:]]' or address is distinct from
   (case when action='create' then payload->>'recipient' else r.recipient end)
   or exists(select from outreach_restrictions where startup_id=sid and domain=host and (outreach_id is distinct from o.id or state<>'reserved'))
   or exists(select from mail_observations x join mail_messages m on m.id=x.message_id where m.startup_id=sid and lower(m.recipient)=lower(address)
     and (x.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or (x.kind='REPLIED' and x.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
   then raise exception 'Ineligible recipient'; end if;
 end if;
 if action='create' then
  o.prospect_id:=(target->>'id')::uuid;
  op:='outreach:'||o.batch_id||':'||o.prospect_id;
  if not exists(select from outreach_batches b where b.id=o.batch_id and b.startup_id=sid and b.user_id=actor and b.status='generating'
    and b.requested_count>(select count(*) from outreach where startup_id=sid and batch_id=b.id))
   or exists(select from outreach where startup_id=sid and batch_id=o.batch_id and prospect_id=o.prospect_id)
   or not exists(select from usage_events where startup_id=sid and user_id=actor and operation_key=op and outcome='confirmed'
     and runtime_ai->>'workflow'='outreach.generate' and runtime_ai->>'model'=payload->>'model')
   then raise exception 'Generation receipt required'; end if;
  insert into outreach(startup_id,prospect_id,decision_maker_id,evaluation_id,batch_id,draft_provider,draft_model,draft_generated_at)
   values(sid,o.prospect_id,o.decision_maker_id,o.evaluation_id,o.batch_id,payload->>'provider',payload->>'model',clock_timestamp()) returning * into o;
  r.recipient:=address;
  r.context_snapshot:=jsonb_build_object('evaluation',o.evaluation_id,'icpRevision',target->'icp_revision','domain',host,'promptVersion',payload->>'promptVersion','review',payload->'review');
  r.settings:=payload->'settings';
 elsif action<>'revoke' and (host is distinct from r.context_snapshot->>'domain' or o.prospect_id::text is distinct from target->>'id') then raise exception 'Company changed';
 end if;
 if action in ('create','edit','revoke') then
  subj:=coalesce(payload->>'subject',r.subject);
  content:=coalesce(payload->>'body',r.body);
  if length(trim(subj)) not between 1 and 200 or subj~'[[:cntrl:]]' or length(trim(content)) not between 1 and 20000 then raise exception 'Invalid draft'; end if;
  insert into outreach_draft_revisions(startup_id,outreach_id,revision,recipient,subject,body,content_hash,context_snapshot,settings)
   values(sid,o.id,coalesce(r.revision,0)+1,r.recipient,subj,content,
    encode(sha256(convert_to(jsonb_build_array(r.recipient,subj,content)::text,'UTF8')),'hex'),r.context_snapshot,r.settings)
   returning * into r;
  update outreach set subject=subj,body=content,status='draft',approved_at=null where id=o.id returning * into o;
 elsif action='approve' then
  if o.status<>'draft' or r.approved_at is not null then raise exception 'Review required'; end if;
  update outreach_draft_revisions set approved_by=actor,approved_at=clock_timestamp() where id=r.id returning * into r;
  update outreach set status='approved',approved_at=r.approved_at where id=o.id returning * into o;
 elsif action='enqueue' then
  if o.status<>'approved' or r.approved_by is distinct from actor or payload->'confirm' is distinct from 'true'::jsonb then raise exception 'Approval required'; end if;
  if not exists(select from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required and gmail_refresh_cipher is not null)
   then raise exception 'Mailbox required'; end if;
  result:=email_accounting(sid,actor,r.id,'reserve',payload);
  if result<>'reserved' then raise exception 'Reservation unavailable'; end if;
  insert into outreach_restrictions(startup_id,domain,outreach_id,state) values(sid,host,o.id,'reserved');
  update outreach set status='queued' where id=o.id returning * into o;
 elsif action='check' and (o.status<>'queued' or r.approved_by is distinct from actor or not exists(select from outreach_restrictions where startup_id=sid and outreach_id=o.id and domain=host and state='reserved')) then raise exception 'Not queued';
 end if;
 return jsonb_build_object('id',o.id,'revisionId',r.id,'status',o.status);
end $$;
revoke all on function public.outreach_revision(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.outreach_revision(uuid,uuid,text,jsonb) to service_role;
create function public.outreach_dispatch(sid uuid, actor uuid, rid uuid, action text, payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare d outreach_draft_revisions; m mail_messages; result text; mid uuid; sender_address text;
begin
 perform 1 from startups where id=sid for update;
 select * into strict d from outreach_draft_revisions where id=rid and startup_id=sid and approved_by=actor and stage=0 for update;
 if action='claim' then
  perform outreach_revision(sid,actor,'check',payload||jsonb_build_object('revisionId',rid));
  select email into sender_address from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required
    and gmail_refresh_cipher=payload->>'cipher' and email=payload->>'sender' for update;
  if not found then return 'blocked'; end if;
  result:=email_accounting(sid,actor,rid,'claim',payload);
  if result<>'claimed' then return result; end if;
  mid:=(payload->>'claim')::uuid;
  insert into mail_messages(id,startup_id,outreach_id,draft_revision_id,request_key,tracking_token,sender,recipient,subject,body,links,internet_message_id)
   values(mid,sid,d.outreach_id,rid,'outreach:'||d.outreach_id,(payload->>'token')::uuid,sender_address,d.recipient,d.subject,d.body,payload->'links','<'||mid||'@'||split_part(sender_address,'@',2)||'>');
  update outreach set status='sending' where id=d.outreach_id;
  return result;
 end if;
 if action is null or action not in ('uncertain','failed','confirmed') then return 'blocked'; end if;
 select * into strict m from mail_messages where startup_id=sid and id=(payload->>'claim')::uuid and draft_revision_id=rid for update;
 result:=email_accounting(sid,actor,rid,action,payload);
 if result<>'settled' then return result; end if;
 if action='confirmed' then
  update mail_messages set submission='SUBMITTED',gmail_id=payload->>'gmail_id',thread_id=payload->>'thread_id',accepted_at=clock_timestamp() where id=m.id;
  update outreach set status='sent',sent_at=clock_timestamp() where id=d.outreach_id;
  update outreach_restrictions set state='contacted',first_contacted_at=clock_timestamp() where startup_id=sid and outreach_id=d.outreach_id;
 elsif action='failed' then
  update mail_messages set submission='SEND_FAILED' where id=m.id;
  update outreach set status='failed' where id=d.outreach_id;
  delete from outreach_restrictions where startup_id=sid and outreach_id=d.outreach_id and state in ('reserved','uncertain');
 else
  update mail_messages set submission='DELIVERY_UNKNOWN' where id=m.id;
  update outreach set status='uncertain' where id=d.outreach_id;
  update outreach_restrictions set state='uncertain' where startup_id=sid and outreach_id=d.outreach_id;
 end if;
 return result;
end $$;
revoke all on function public.outreach_dispatch(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.outreach_dispatch(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 29 $$;
commit;
