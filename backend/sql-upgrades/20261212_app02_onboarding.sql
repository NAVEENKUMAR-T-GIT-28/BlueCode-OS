begin;

-- Serialize create/edit/approve against the same workspace as founder_save_profile.
create function public.founder_write_icp(sid uuid, actor uuid, criteria jsonb, reviewed_at timestamptz)
returns public.icps language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
  workspace startups;
  draft icps;
  cap integer;
begin
  select * into strict workspace from startups where id=sid for update;
  if not exists(select from users where id=actor and startup_id=sid) then raise no_data_found; end if;
  if not workspace.setup_complete or btrim(workspace.company_name)='' or btrim(workspace.product)=''
     or coalesce(btrim(workspace.problem_solved),'')='' then
    raise exception 'Complete Startup Setup first' using errcode='P0001';
  end if;
  select * into draft from icps where startup_id=sid order by created_at desc,id limit 1 for update;
  if criteria is null then
    if draft.id is null then raise no_data_found; end if;
    if reviewed_at is not null and draft.updated_at<>reviewed_at then
      raise exception 'Criteria changed. Reload the review.' using errcode='P0001';
    end if;
  else
    draft:=jsonb_populate_record(draft,criteria - array['id','startup_id','is_approved','approved_at','updated_at','created_at']);
  end if;
  if coalesce(btrim(draft.name),'')='' or coalesce(btrim(draft.company_size),'')=''
     or coalesce(btrim(draft.geography),'')='' or coalesce(btrim(draft.pain_points),'')=''
     or coalesce(cardinality(draft.industries),0) not between 1 and 30
     or coalesce(cardinality(draft.roles),0) not between 1 and 30
     or exists(select from unnest(draft.roles||draft.industries) item where coalesce(btrim(item),'')='')
     or draft.objective is distinct from 'Book qualified discovery conversations' then
    raise exception 'Incomplete ICP criteria' using errcode='22023';
  end if;
  if criteria is null then
    if not draft.is_approved then
      update icps set is_approved=true,approved_at=now() where id=draft.id and startup_id=sid returning * into draft;
      insert into activities(startup_id,user_id,title,detail,kind) values(sid,actor,'ICP approved','Your approved ICP is now in use.','check');
    end if;
  elsif draft.id is null then
    select p.max_icps into cap from subscriptions s join plans p on p.code=s.plan_code
      where s.startup_id=sid order by s.created_at desc,s.id desc limit 1;
    if (select count(*) from icps where startup_id=sid)>=coalesce(cap,0) then
      raise exception 'ICP allowance exhausted' using errcode='P0001';
    end if;
    insert into icps(startup_id,name,industries,roles,geography,company_size,pain_points,target_company_types,objective,exclusions)
    values(sid,draft.name,draft.industries,draft.roles,draft.geography,draft.company_size,draft.pain_points,draft.target_company_types,draft.objective,coalesce(draft.exclusions,''))
    returning * into draft;
  else
    update icps set name=draft.name,industries=draft.industries,roles=draft.roles,geography=draft.geography,
      company_size=draft.company_size,pain_points=draft.pain_points,target_company_types=draft.target_company_types,
      objective=draft.objective,exclusions=coalesce(draft.exclusions,''),is_approved=false,approved_at=null
      where id=draft.id and startup_id=sid returning * into draft;
  end if;
  return draft;
end $$;
revoke all on function public.founder_write_icp(uuid,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.founder_write_icp(uuid,uuid,jsonb,timestamptz) to service_role;

create function public.guard_founder_booking() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.booking_url is distinct from old.booking_url and nullif(new.booking_url,'') is not null
     and (not new.setup_complete or not coalesce((select is_approved from icps where startup_id=new.id
       order by created_at desc,id limit 1),false)) then
    raise exception 'Approve your ICP before saving a booking link' using errcode='P0001';
  end if;
  return new;
end $$;
create trigger founder_booking_stage before update of booking_url on public.startups
for each row execute function public.guard_founder_booking();
create or replace function public.bluecode_schema_version() returns integer
language sql stable security definer set search_path=public,pg_temp as $$ select 13 $$;
commit;
