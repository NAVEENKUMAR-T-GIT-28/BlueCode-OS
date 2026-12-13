begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if public.bluecode_schema_version() is distinct from 32 then
  raise exception 'Expected schema 32';
 end if;
end $$;

-- Legacy rows are preserved and remain ineligible because purpose is NULL.
alter table public.auth_challenges
 add column purpose text,
 add column delivery_state text,
 add column invalidated_at timestamptz;

alter table public.auth_challenges
 add constraint auth_challenges_purpose
  check (purpose is null or purpose='password_reset'),
 add constraint auth_challenges_delivery_state
  check (delivery_state is null or delivery_state in ('pending','accepted','failed')),
 add constraint auth_challenges_password_recovery_shape check (
  purpose is null or (
   purpose is not null
   and purpose='password_reset'
   and delivery_state is not null
   and delivery_state in ('pending','accepted','failed')
   and otp_digest is not null
   and otp_digest ~ '^[0-9a-f]{64}$'
   and created_at is not null
   and expires_at is not null
   and expires_at=created_at+interval '5 minutes'
   and attempts is not null
   and attempts between 0 and 5
   and (
    (verified_at is null and reset_digest is null and reset_expires_at is null)
    or
    (verified_at is not null
     and reset_digest is not null
     and reset_digest ~ '^[0-9a-f]{64}$'
     and reset_expires_at is not null
     and delivery_state='accepted'
     and attempts<5
     and verified_at>=created_at
     and verified_at<expires_at
     and reset_expires_at=verified_at+interval '5 minutes')
   )
   -- Failed mail and exhausted OTPs must be terminally invalidated.
   and (delivery_state<>'failed' or invalidated_at is not null)
   and (attempts<5 or invalidated_at is not null)
   -- Consumption is a successful reset. Supersession may invalidate a
   -- verified challenge, while a consumed challenge cannot be invalidated.
   and (consumed_at is null or (verified_at is not null and invalidated_at is null))
  ) is true
 ),
 add constraint auth_challenges_invalidation_timestamp
  check (invalidated_at is null or invalidated_at>=created_at);

-- Expired rows are deliberately not excluded by time-dependent predicates.
-- The RPC will invalidate old open rows transactionally before replacement.
create unique index auth_challenges_one_open_recovery
 on public.auth_challenges(startup_id,user_id,purpose)
 where purpose='password_reset' and consumed_at is null and invalidated_at is null;
create index auth_challenges_recovery_expiry
 on public.auth_challenges(expires_at)
 where purpose='password_reset';

create table public.recovery_limits(
 action text not null check(action in ('request','verify','reset')),
 scope text not null check(scope in ('ip','account')),
 key_digest text not null check(key_digest ~ '^[0-9a-f]{64}$'),
 window_start timestamptz not null,
 hits integer not null check(hits>0),
 primary key(action,scope,key_digest)
);
alter table public.recovery_limits enable row level security;
revoke all on public.recovery_limits from public,anon,authenticated;
grant select,insert,update,delete on public.recovery_limits to service_role;
create index recovery_limits_expiry on public.recovery_limits(window_start);

create or replace function public.recovery_limit(
 p_action text,
 p_ip_key text,
 p_account_key text
)
returns text
language plpgsql
security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_ip_limit integer;
 v_account_limit integer;
 v_limit integer;
 v_scope text;
 v_key text;
 v_hits integer;
begin
 if p_action is null or p_action not in ('request','verify','reset')
  or p_ip_key is null or p_ip_key !~ '^[0-9a-f]{64}$'
  or p_account_key is null or p_account_key !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid recovery limiter input' using errcode='22023';
 end if;

 case p_action
  when 'request' then v_ip_limit:=15; v_account_limit:=5;
  when 'verify' then v_ip_limit:=20; v_account_limit:=10;
  when 'reset' then v_ip_limit:=10; v_account_limit:=5;
 end case;

 foreach v_scope in array array['ip','account'] loop
  if v_scope='ip' then
   v_key:=p_ip_key; v_limit:=v_ip_limit;
  else
   v_key:=p_account_key; v_limit:=v_account_limit;
  end if;

  insert into public.recovery_limits as rl(action,scope,key_digest,window_start,hits)
  values(p_action,v_scope,v_key,clock_timestamp(),1)
  on conflict(action,scope,key_digest) do update set (hits,window_start)=(select
   case
    when rl.window_start+interval '15 minutes'<=tick.ts then 1
    else least(rl.hits,v_limit)+1
   end,
   case
    when rl.window_start+interval '15 minutes'<=tick.ts then tick.ts
    else rl.window_start
   end from (select clock_timestamp() as ts offset 0) tick)
  returning hits into v_hits;

  if v_hits>v_limit then return v_scope||'_limited'; end if;
 end loop;
 return 'ok';
end;
$$;

revoke execute on function public.recovery_limit(text,text,text)
 from public,anon,authenticated;
grant execute on function public.recovery_limit(text,text,text) to service_role;

create or replace function public.request_password_reset(
 p_email text,
 p_id uuid,
 p_otp_digest text
)
returns text
language plpgsql
security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text;
 v_user_id uuid;
 v_startup_id uuid;
 v_now timestamptz;
 v_last_request timestamptz;
begin
 if p_email is null or p_id is null or p_otp_digest is null then
  raise exception 'Invalid password recovery request' using errcode='22023';
 end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 or p_otp_digest !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid password recovery request' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u
 where lower(u.email)=v_email and u.role='owner';
 if not found then return 'ignored'; end if;

 -- Maintain the shared workspace -> user -> challenge lock order.
 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return 'ignored'; end if;
 perform 1 from public.users u
 where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner'
 for update;
 if not found then return 'ignored'; end if;

 v_now:=clock_timestamp();
 select max(ac.created_at) into v_last_request
 from public.auth_challenges ac
 where ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset';
 if v_last_request is not null
  and v_last_request+interval '60 seconds'>v_now then
  return 'ignored';
 end if;

 update public.auth_challenges ac set invalidated_at=v_now
 where ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset' and ac.consumed_at is null
  and ac.invalidated_at is null;

 insert into public.auth_challenges(
  id,startup_id,user_id,purpose,delivery_state,otp_digest,attempts,created_at,expires_at
 ) values(
  p_id,v_startup_id,v_user_id,'password_reset','pending',p_otp_digest,0,
  v_now,v_now+interval '5 minutes'
 );
 return 'created';
end;
$$;
revoke execute on function public.request_password_reset(text,uuid,text)
 from public,anon,authenticated;
grant execute on function public.request_password_reset(text,uuid,text) to service_role;

create or replace function public.finish_reset_delivery(
 p_email text,
 p_id uuid,
 p_accepted boolean
)
returns boolean
language plpgsql
security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text;
 v_user_id uuid;
 v_startup_id uuid;
 v_now timestamptz;
begin
 if p_email is null or p_id is null or p_accepted is null then
  raise exception 'Invalid password delivery result' using errcode='22023';
 end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 then
  raise exception 'Invalid password delivery result' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u where lower(u.email)=v_email and u.role='owner';
 if not found then return false; end if;

 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return false; end if;
 perform 1 from public.users u where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner' for update;
 if not found then return false; end if;

 perform 1 from public.auth_challenges ac where ac.id=p_id
  and ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset' for update;
 if not found then return false; end if;

 v_now:=clock_timestamp();
 update public.auth_challenges ac
 set delivery_state=case when p_accepted then 'accepted' else 'failed' end,
  invalidated_at=case when p_accepted then null else v_now end
 where ac.id=p_id and ac.startup_id=v_startup_id and ac.user_id=v_user_id
  and ac.purpose='password_reset' and ac.delivery_state='pending'
  and ac.consumed_at is null and ac.invalidated_at is null
  and ac.verified_at is null and ac.expires_at>v_now;
 return found;
end;
$$;
revoke execute on function public.finish_reset_delivery(text,uuid,boolean)
 from public,anon,authenticated;
grant execute on function public.finish_reset_delivery(text,uuid,boolean) to service_role;

create or replace function public.verify_reset_otp(p_email text,p_id uuid,p_expected_digest text,p_match boolean,p_reset_digest text)
returns text
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text; v_user_id uuid; v_startup_id uuid; v_now timestamptz;
 v_challenge public.auth_challenges%rowtype;
begin
 if p_email is null or p_id is null or p_match is null or p_expected_digest is null
 or p_expected_digest !~ '^[0-9a-f]{64}$' or p_reset_digest is null
 or p_reset_digest !~ '^[0-9a-f]{64}$' then
 raise exception 'Invalid recovery input' using errcode='22023'; end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 then
  raise exception 'Invalid recovery input' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u where lower(u.email)=v_email and u.role='owner';
 if not found then return 'invalid'; end if;

 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return 'invalid'; end if;
 perform 1 from public.users u where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner' for update;
 if not found then return 'invalid'; end if;

 select ac.* into v_challenge from public.auth_challenges ac
 where ac.id=p_id and ac.startup_id=v_startup_id and ac.user_id=v_user_id
 and ac.purpose='password_reset' for update;
 if not found then return 'invalid'; end if;
 v_now:=clock_timestamp();
 if v_challenge.otp_digest is distinct from p_expected_digest
 or v_challenge.delivery_state is distinct from 'accepted'
 or v_challenge.invalidated_at is not null or v_challenge.consumed_at is not null
 or v_challenge.verified_at is not null or v_challenge.attempts>=5
 or v_challenge.expires_at<=v_now then return 'invalid'; end if;
 if not p_match then
 update public.auth_challenges ac set attempts=ac.attempts+1,
 invalidated_at=case when ac.attempts+1=5 then v_now else null end where ac.id=p_id;
 return 'invalid';
 end if;
 update public.auth_challenges ac set verified_at=v_now,reset_digest=p_reset_digest,
 reset_expires_at=v_now+interval '5 minutes' where ac.id=p_id;
 return 'verified';
end;
$$;
revoke execute on function public.verify_reset_otp(text,uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.verify_reset_otp(text,uuid,text,boolean,text) to service_role;

create or replace function public.complete_password_reset(p_email text,p_id uuid,p_reset_digest text,p_password_hash text)
returns boolean
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_email text; v_user_id uuid; v_startup_id uuid; v_now timestamptz;
 v_challenge public.auth_challenges%rowtype;
begin
 if p_email is null or p_id is null or p_reset_digest is null or p_reset_digest !~ '^[0-9a-f]{64}$'
 or p_password_hash is null or p_password_hash !~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$' then
 raise exception 'Invalid recovery input' using errcode='22023'; end if;
 v_email:=lower(btrim(p_email));
 if v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$'
  or length(v_email)>254 then
  raise exception 'Invalid recovery input' using errcode='22023';
 end if;

 select u.id,u.startup_id into v_user_id,v_startup_id
 from public.users u where lower(u.email)=v_email and u.role='owner';
 if not found then return false; end if;

 perform 1 from public.startups s where s.id=v_startup_id for update;
 if not found then return false; end if;
 perform 1 from public.users u where u.id=v_user_id and u.startup_id=v_startup_id
  and lower(u.email)=v_email and u.role='owner' for update;
 if not found then return false; end if;

 select ac.* into v_challenge from public.auth_challenges ac
 where ac.id=p_id and ac.startup_id=v_startup_id and ac.user_id=v_user_id
 and ac.purpose='password_reset' for update;
 if not found then return false; end if;
 v_now:=clock_timestamp();
 if v_challenge.delivery_state is distinct from 'accepted' or v_challenge.verified_at is null
 or v_challenge.consumed_at is not null or v_challenge.invalidated_at is not null
 or v_challenge.reset_digest is distinct from p_reset_digest
 or v_challenge.reset_expires_at is null or v_challenge.reset_expires_at<=v_now then return false; end if;
 update public.auth_challenges ac set consumed_at=v_now where ac.id=p_id;
 if not found then raise exception 'Recovery invariant failed'; end if;
 update public.users u set password_hash=p_password_hash where u.id=v_user_id and u.startup_id=v_startup_id;
 if not found then raise exception 'Recovery invariant failed'; end if;
 update public.auth_challenges ac set invalidated_at=v_now where ac.user_id=v_user_id
 and ac.startup_id=v_startup_id and ac.purpose='password_reset' and ac.id<>p_id
 and ac.consumed_at is null and ac.invalidated_at is null;
 perform 1 from public.founder_sessions fs where fs.user_id=v_user_id and fs.startup_id=v_startup_id
 and fs.revoked_at is null order by fs.id for update;
 update public.founder_sessions fs set revoked_at=clock_timestamp() where fs.user_id=v_user_id
 and fs.startup_id=v_startup_id and fs.revoked_at is null;
 return true;
end;
$$;
revoke execute on function public.complete_password_reset(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.complete_password_reset(text,uuid,text,text) to service_role;

create or replace function public.issue_founder_session(p_user_id uuid,p_startup_id uuid,p_expected_hash text,p_refresh_digest text,p_login boolean)
returns table(id uuid,expires_at timestamptz)
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_now timestamptz; v_hash text;
begin
 if p_user_id is null or p_startup_id is null or p_expected_hash is null or p_expected_hash=''
 or p_refresh_digest is null or p_refresh_digest !~ '^[0-9a-f]{64}$' or p_login is null then
 raise exception 'Invalid session input' using errcode='22023'; end if;
 perform 1 from public.startups s where s.id=p_startup_id and s.status='active' for share;
 if not found then return; end if;
 select u.password_hash into v_hash from public.users u where u.id=p_user_id
 and u.startup_id=p_startup_id and u.role in ('owner','member') for update;
 if not found or v_hash is distinct from p_expected_hash then return; end if;
 v_now:=clock_timestamp();
 if p_login then update public.users u set last_login_at=v_now where u.id=p_user_id and u.startup_id=p_startup_id; end if;
 return query insert into public.founder_sessions as fs(user_id,startup_id,refresh_digest,created_at,expires_at)
 values(p_user_id,p_startup_id,p_refresh_digest,v_now,v_now+interval '168 hours') returning fs.id,fs.expires_at;
end;
$$;
revoke execute on function public.issue_founder_session(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.issue_founder_session(uuid,uuid,text,text,boolean) to service_role;

create or replace function public.rotate_founder_session(p_previous_digest text,p_next_digest text)
returns table(id uuid,user_id uuid,startup_id uuid,expires_at timestamptz)
language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp
as $$
declare
 v_id uuid; v_user uuid; v_startup uuid; v_now timestamptz;
begin
 if p_previous_digest is null or p_next_digest is null or p_previous_digest !~ '^[0-9a-f]{64}$'
 or p_next_digest !~ '^[0-9a-f]{64}$' or p_previous_digest=p_next_digest then
 raise exception 'Invalid session input' using errcode='22023'; end if;
 select fs.id,fs.user_id,fs.startup_id into v_id,v_user,v_startup from public.founder_sessions fs
 where fs.refresh_digest=p_previous_digest;
 if not found then return; end if;
 perform 1 from public.startups s where s.id=v_startup and s.status='active' for share;
 if not found then return; end if;
 perform 1 from public.users u where u.id=v_user and u.startup_id=v_startup and u.role in ('owner','member') for update;
 if not found then return; end if;
 perform 1 from public.founder_sessions fs where fs.id=v_id and fs.user_id=v_user and fs.startup_id=v_startup for update;
 if not found then return; end if;
 v_now:=clock_timestamp();
 return query update public.founder_sessions fs set refresh_digest=p_next_digest
 where fs.id=v_id and fs.user_id=v_user and fs.startup_id=v_startup
 and fs.refresh_digest=p_previous_digest and fs.revoked_at is null and fs.expires_at>v_now
 returning fs.id,fs.user_id,fs.startup_id,fs.expires_at;
end;
$$;
revoke execute on function public.rotate_founder_session(text,text) from public,anon,authenticated;
grant execute on function public.rotate_founder_session(text,text) to service_role;

create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 33 $$;
commit;
