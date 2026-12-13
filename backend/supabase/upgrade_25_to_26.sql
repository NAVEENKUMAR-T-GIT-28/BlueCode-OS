-- Durable, short-lived Gmail OAuth state. Existing mailbox data is untouched.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 25 then raise exception 'Expected schema 25'; end if; end $$;
create table public.gmail_oauth_states (
 startup_id uuid not null references public.startups(id) on delete cascade,
 provider text not null check (provider='google'),
 founder_id uuid not null,
 session_id uuid not null,
 state_hash text not null check (length(state_hash)=64),
 origin text not null,
 expires_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(startup_id,provider)
);
alter table public.mailbox_connections add column reauth_required boolean not null default false;
alter table public.gmail_oauth_states enable row level security;
revoke all on public.gmail_oauth_states from public,anon,authenticated;
grant select,insert,delete on public.gmail_oauth_states to service_role;
create index gmail_oauth_states_expiry on public.gmail_oauth_states(expires_at);
-- Serialize mailbox lifecycle transitions without holding locks across Google requests.
alter table public.gmail_oauth_states add column consumed boolean not null default false;
create function public.gmail_mailbox_transition(sid uuid, action text, payload jsonb default '{}'::jsonb)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare st public.gmail_oauth_states%rowtype; mb public.mailbox_connections%rowtype;
begin
 perform 1 from public.startups where id=sid for update;
 if not found then return false; end if;
 if action='disconnect' then
  delete from public.gmail_oauth_states where startup_id=sid and provider='google';
  update public.mailbox_connections set connected=false,reauth_required=false,gmail_refresh_cipher=null,updated_at=clock_timestamp() where startup_id=sid and provider='google';
  return true;
 end if;
 select * into st from public.gmail_oauth_states where startup_id=sid and provider='google' for update;
 if action='begin' then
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
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 26 $$;
commit;
