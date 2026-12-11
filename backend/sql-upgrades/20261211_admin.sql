begin;
create view public.admin_workspace_directory with (security_invoker=true) as
select s.id,s.company_name,s.status,s.created_at,s.product,s.geography,
 u.id as founder_id,u.name as founder_name,u.email as founder_email,
 sub.plan_code,sub.status as subscription_status
from public.startups s left join public.users u on u.startup_id=s.id
left join lateral (select plan_code,status from public.subscriptions where startup_id=s.id order by created_at desc,id desc limit 1) sub on true;

create view public.admin_user_directory with (security_invoker=true) as
select u.id,u.name,u.email,u.role,u.created_at,u.last_login_at,w.id as startup_id,w.company_name,w.status,w.plan_code,w.subscription_status
from public.users u join public.admin_workspace_directory w on w.id=u.startup_id;
revoke all on public.admin_workspace_directory, public.admin_user_directory from public,anon,authenticated;
grant select on public.admin_workspace_directory, public.admin_user_directory to service_role;

create function public.admin_metrics(section text, since_at timestamptz, until_at timestamptz, tenant uuid default null)
returns jsonb language plpgsql stable set search_path=pg_catalog,public,pg_temp as $$
declare result jsonb='{}';
begin
 if section in ('dashboard','workspace') then
  select jsonb_build_object('registered_workspaces',count(*),'active_workspaces',count(*) filter(where status='active'),'suspended_workspaces',count(*) filter(where status='suspended')) into result from startups where tenant is null or id=tenant;
  result=result||jsonb_build_object('registered_founders',(select count(*) from users where tenant is null or startup_id=tenant),
   'icps',(select count(*) from icps where tenant is null or startup_id=tenant),
   'subscription_status_counts',(select coalesce(jsonb_object_agg(status,n),'{}') from (select status,count(*) n from subscriptions where tenant is null or startup_id=tenant group by status) s));
 end if;
 if section in ('dashboard','workspace','prospects') then
  result=result||(select jsonb_build_object('current_prospects',count(*),'qualified',count(*) filter(where icp_fit_score>=70),
   'hot',count(*) filter(where icp_fit_score>=90),'high',count(*) filter(where icp_fit_score between 70 and 89),'medium',count(*) filter(where icp_fit_score between 50 and 69),'low',count(*) filter(where icp_fit_score between 0 and 49),'unscored',count(*) filter(where icp_fit_score is null)) from prospects where tenant is null or startup_id=tenant)
   ||jsonb_build_object('current_contacts',(select count(*) from decision_makers where tenant is null or startup_id=tenant),'current_signals',(select count(*) from prospect_signals where tenant is null or startup_id=tenant));
 end if;
 if section in ('dashboard','workspace','usage','prospects') then
  result=result||(select jsonb_build_object('research_units',coalesce(sum(units) filter(where kind='ai_prospect'),0),'discovery_units',coalesce(sum(units) filter(where kind='dm_search'),0),'draft_generation_units',coalesce(sum(units) filter(where kind='email_draft'),0),'recorded_cost_inr',coalesce(sum(cost_inr),0)) from usage_events where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at);
 end if;
 if section in ('dashboard','workspace','provider') then
  result=result||(select jsonb_build_object('hunter_requests',count(*),'requests_reporting_credits',count(reported_credits),'reported_hunter_credits',sum(reported_credits),'recorded_http_errors',count(*) filter(where http_status>=400)) from hunter_requests where (tenant is null or startup_id=tenant) and requested_at>=since_at and requested_at<until_at);
 end if;
 if section in ('dashboard','workspace','email') then
  result=result||(select jsonb_build_object('initial_submissions',count(*) filter(where submission='SUBMITTED' and request_key like 'outreach:%'),'followup_submissions',count(*) filter(where submission='SUBMITTED' and request_key like 'followup:%'),'failed_submissions',count(*) filter(where submission='SEND_FAILED')) from mail_messages where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at)
  ||jsonb_build_object('recorded_replies',(select count(*) from outreach_replies where (tenant is null or startup_id=tenant) and received_at>=since_at and received_at<until_at),
  'recorded_delivery_events',(select count(*) from email_events where event_type='delivered' and (tenant is null or startup_id=tenant) and occurred_at>=since_at and occurred_at<until_at),
  'approved_outreach',(select count(*) from outreach where (tenant is null or startup_id=tenant) and approved_at>=since_at and approved_at<until_at),
  'recorded_bounced_messages',(select count(distinct m.id) from mail_messages m join mail_observations o on o.message_id=m.id where o.kind='BOUNCED' and (tenant is null or m.startup_id=tenant) and o.observed_at>=since_at and o.observed_at<until_at));
 end if;
 if section in ('dashboard','workspace','usage') then
  result=result||jsonb_build_object('recorded_ai_operations',(select coalesce(sum(units),0) from usage_events where kind in ('ai_prospect','ai_evaluation','email_draft') and (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at));
 end if;
 if section='provider' then
  result=result||jsonb_build_object('provider','Hunter','health',null,'invoice_cost',null,
   'allowance_items_by_cycle_start',(select count(*) from hunter_allowances where (tenant is null or startup_id=tenant) and cycle>=since_at and cycle<until_at));
 end if;
 if section='followups' then
  select coalesce(jsonb_object_agg(status,n),'{}') into result from (select status,count(*) n from followup_sequences where tenant is null or startup_id=tenant group by status) s;
 elsif section in ('activity','features') then
  select jsonb_build_object('recorded_activities',count(*),'active_utc_days',count(distinct (created_at at time zone 'UTC')::date),'last_activity',max(created_at)) into result from activities where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at;
  result=result||(select jsonb_build_object('features',coalesce(jsonb_object_agg(kind,n),'{}'),'most_used_feature',(array_agg(kind order by n desc,kind))[1]) from (select kind,count(*) n from activities where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at group by kind) s);
 elsif section='trends' then
  select jsonb_build_object('days',coalesce(jsonb_agg(to_jsonb(d) order by day),'[]')) into result from (select (created_at at time zone 'UTC')::date as day,sum(units) units,sum(cost_inr) recorded_cost_inr from usage_events where (tenant is null or startup_id=tenant) and created_at>=since_at and created_at<until_at group by 1) d;
 end if;
 return result;
end $$;

create function public.admin_user_usage(actor uuid, since_at timestamptz, until_at timestamptz)
returns jsonb language sql stable set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object('recorded_cost_inr',coalesce(sum(cost_inr),0),'units_by_kind',coalesce(jsonb_object_agg(kind,units),'{}')) from
 (select kind,sum(units) units,sum(cost_inr) cost_inr from usage_events where user_id=actor and created_at>=since_at and created_at<until_at group by kind) u
$$;
revoke all on function public.admin_user_usage(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_user_usage(uuid,timestamptz,timestamptz) to service_role;

create function public.admin_update_resource(operator_id uuid, session_id uuid, resource text, target uuid, patch jsonb, correlation text)
returns jsonb language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare before_state jsonb; after_state jsonb;
begin
 perform 1 from admin_users u join admin_sessions s on s.admin_user_id=u.id
 where u.id=operator_id and s.id=session_id and u.is_active and u.role='super_admin' and u.token_version=s.token_version and s.revoked_at is null and s.expires_at>clock_timestamp() for share of u,s;
 if not found then raise sqlstate '42501' using message='Administrator session has ended'; end if;
 if resource='startup' and patch ? 'status' and patch-'status'='{}' then
  select jsonb_build_object('status',status) into before_state from startups where id=target for update;
  update startups set status=patch->>'status' where id=target returning jsonb_build_object('status',status) into after_state;
 elsif resource='subscription' and patch<>'{}' and patch-array['status','plan_code','ends_at']='{}' then
  select jsonb_build_object('status',status,'plan_code',plan_code,'ends_at',ends_at) into before_state from subscriptions where id=target for update;
  update subscriptions set status=coalesce(patch->>'status',status),plan_code=coalesce(patch->>'plan_code',plan_code),ends_at=case when patch?'ends_at' then (patch->>'ends_at')::timestamptz else ends_at end
   where id=target returning jsonb_build_object('status',status,'plan_code',plan_code,'ends_at',ends_at) into after_state;
 else raise sqlstate '22023' using message='Unsupported mutation'; end if;
 if after_state is null then return null; end if;
 insert into admin_audit_events(admin_user_id,action,resource_type,resource_id,details) values(operator_id,resource||'.updated',resource,target::text,jsonb_build_object('before',before_state,'after',after_state,'requestId',correlation));
 return after_state||jsonb_build_object('id',target);
end $$;
revoke all on function public.admin_metrics(text,timestamptz,timestamptz,uuid),public.admin_update_resource(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.admin_metrics(text,timestamptz,timestamptz,uuid),public.admin_update_resource(uuid,uuid,text,uuid,jsonb,text) to service_role;
create function public.admin_start_session(operator_id uuid, expected_version integer, new_session uuid, until_at timestamptz, correlation text)
returns boolean language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 update admin_users set last_login_at=clock_timestamp() where id=operator_id and is_active and role='super_admin' and token_version=expected_version;
 if not found then return false; end if;
 insert into admin_sessions(id,admin_user_id,token_version,expires_at) values(new_session,operator_id,expected_version,until_at);
 insert into admin_audit_events(admin_user_id,action,resource_type,details) values(operator_id,'admin.auth.login','session',jsonb_build_object('requestId',correlation));
 return true;
end $$;

create function public.admin_end_session(operator_id uuid, calling_session uuid, target_session uuid, correlation text)
returns boolean language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 perform 1 from admin_users where id=operator_id and is_active and role='super_admin' for update;
 if not found then return false; end if;
 perform 1 from admin_sessions s join admin_users u on u.id=s.admin_user_id where s.id=calling_session and u.id=operator_id and s.token_version=u.token_version and s.expires_at>clock_timestamp() and s.revoked_at is null for update of s;
 if not found then return false; end if;
 update admin_sessions set revoked_at=clock_timestamp() where id=target_session and admin_user_id=operator_id and revoked_at is null;
 if not found then return false; end if;
 insert into admin_audit_events(admin_user_id,action,resource_type,resource_id,details)
 values(operator_id,'admin.session.revoked','session',target_session::text,jsonb_build_object('requestId',correlation));
 return true;
end $$;
revoke all on function public.admin_start_session(uuid,integer,uuid,timestamptz,text),public.admin_end_session(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_start_session(uuid,integer,uuid,timestamptz,text),public.admin_end_session(uuid,uuid,uuid,text) to service_role;
commit;
