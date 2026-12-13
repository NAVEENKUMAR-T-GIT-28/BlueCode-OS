begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 26 then raise exception 'Expected schema 26'; end if; end $$;
alter table public.mailbox_connections
 add column refresh_claim uuid,
 add column refresh_until timestamptz,
 add column revocation_id uuid,
 add column revocation_acknowledged boolean not null default false;
create or replace function public.gmail_mailbox_transition(sid uuid, action text, payload jsonb default '{}'::jsonb)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare st public.gmail_oauth_states%rowtype; mb public.mailbox_connections%rowtype;
begin
 perform 1 from public.startups where id=sid for update;
 if not found then return false; end if;
 select * into mb from public.mailbox_connections where startup_id=sid and provider='google' for update;
 if mb.revocation_id is not null then
  if action='ack_revoke' and mb.revocation_id=(payload->>'operation')::uuid then
   update public.mailbox_connections set revocation_acknowledged=true where startup_id=sid and provider='google';
   return true;
  end if;
  return false;
 end if;
 if action='disconnect' then
  if mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' then return false; end if;
  if mb.gmail_refresh_cipher is not null and payload->>'operation' is null then return false; end if;
  update public.mailbox_connections set refresh_claim=null,refresh_until=null,
   revocation_id=case when mb.gmail_refresh_cipher is not null then (payload->>'operation')::uuid end,
   revocation_acknowledged=false where startup_id=sid and provider='google';
  delete from public.gmail_oauth_states where startup_id=sid and provider='google';
  update public.mailbox_connections set connected=false,reauth_required=false,gmail_refresh_cipher=null,updated_at=clock_timestamp() where startup_id=sid and provider='google';
  return true;
 end if;
 select * into st from public.gmail_oauth_states where startup_id=sid and provider='google' for update;
 if action='refresh' then
  if not coalesce(mb.connected,false) or mb.reauth_required or mb.gmail_refresh_cipher is null
   or mb.refresh_until>clock_timestamp() or st.expires_at>clock_timestamp()
   or mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' or payload->>'operation' is null then return false; end if;
  update public.mailbox_connections set refresh_claim=(payload->>'operation')::uuid,refresh_until=clock_timestamp()+interval '1 minute'
   where startup_id=sid and provider='google';
  return true;
 end if;
 if action in ('rotate','invalid','release') then
  if mb.refresh_claim is null or mb.refresh_claim is distinct from (payload->>'operation')::uuid
   or mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' or mb.refresh_until<=clock_timestamp() then return false; end if;
  update public.mailbox_connections set refresh_claim=null,refresh_until=null,
   gmail_refresh_cipher=case when action='rotate' then coalesce(nullif(payload->>'cipher',''),gmail_refresh_cipher) else gmail_refresh_cipher end,
   reauth_required=action='invalid',connected=action<>'invalid',updated_at=clock_timestamp()
   where startup_id=sid and provider='google';
  return true;
 end if;
 if action='begin' then
  if mb.refresh_until>clock_timestamp() then return false; end if;
  if st.state_hash is not null and st.expires_at>clock_timestamp() then return false; end if;
  delete from public.gmail_oauth_states where startup_id=sid and provider='google';
  insert into public.gmail_oauth_states(startup_id,provider,founder_id,session_id,state_hash,origin,expires_at)
  values(sid,'google',(payload->>'founder_id')::uuid,(payload->>'session_id')::uuid,payload->>'state_hash',payload->>'origin',clock_timestamp()+interval '10 minutes');
  return true;
 end if;
 if st.state_hash is null or st.state_hash is distinct from payload->>'state_hash' then return false; end if;
 if action='cancel' then
  delete from public.gmail_oauth_states where startup_id=sid and provider='google'; return true;
 end if;
 if st.expires_at<=clock_timestamp() or st.founder_id is distinct from (payload->>'founder_id')::uuid or st.session_id is distinct from (payload->>'session_id')::uuid or st.origin is distinct from payload->>'origin' then return false; end if;
 if action='consume' then
  if st.consumed then return false; end if;
  update public.gmail_oauth_states set consumed=true where startup_id=sid and provider='google'; return true;
 end if;
 if action<>'finish' or not st.consumed then return false; end if;
 perform 1 from public.founder_sessions s join public.users u on u.id=s.user_id and u.startup_id=s.startup_id join public.startups w on w.id=s.startup_id
 where s.id=st.session_id and s.user_id=st.founder_id and s.startup_id=sid and s.revoked_at is null and s.expires_at>clock_timestamp() and u.role='owner' and w.status='active' for share of s,u;
 if not found then return false; end if;
 select * into mb from public.mailbox_connections where startup_id=sid and provider='google' for update;
 if mb.email is not null and lower(mb.email) is distinct from lower(payload->>'email') then return false; end if;
 if mb.gmail_refresh_cipher is distinct from payload->>'expected_cipher' then return false; end if;
 if coalesce(payload->>'cipher','')='' or coalesce(payload->>'email','')='' then return false; end if;
 insert into public.mailbox_connections(startup_id,provider,email,connected,reauth_required,gmail_refresh_cipher,updated_at)
 values(sid,'google',payload->>'email',true,false,payload->>'cipher',clock_timestamp())
 on conflict(startup_id,provider) do update set email=excluded.email,connected=true,reauth_required=false,gmail_refresh_cipher=excluded.gmail_refresh_cipher,updated_at=excluded.updated_at;
 delete from public.gmail_oauth_states where startup_id=sid and provider='google';
 return true;
end $$;
revoke all on function public.gmail_mailbox_transition(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gmail_mailbox_transition(uuid,text,jsonb) to service_role;
-- Operator only. Never clear an uncertain request based on elapsed time.
create function public.confirm_gmail_removal(sid uuid, op uuid) returns boolean
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
 perform 1 from public.startups where id=sid for update;
 update public.mailbox_connections set revocation_id=null,revocation_acknowledged=false
 where startup_id=sid and provider='google' and not connected and gmail_refresh_cipher is null
 and revocation_id=op and revocation_acknowledged;
 return found;
end $$;
revoke all on function public.confirm_gmail_removal(uuid,uuid) from public,anon,authenticated,service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 27 $$;
commit;
