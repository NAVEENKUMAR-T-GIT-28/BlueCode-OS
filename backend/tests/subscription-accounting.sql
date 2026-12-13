begin;
set local plpgsql.check_asserts=on;
do $$ begin
 if current_database() not in ('upgrade_test','fresh_test') or session_user<>'bc03_local' or inet_server_addr() is distinct from '127.0.0.1'::inet then raise exception 'Disposable local fixture required'; end if;
end $$;
set local role service_role;
do $$
declare a uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); r subscriptions; s subscriptions; v jsonb;
begin
 insert into startups(id,company_name) values(a,'Accounting fixture');
 insert into users(id,startup_id,name,email,password_hash) values(u,a,'Fixture',u||'@example.invalid','unused');
 r:=activate_paid_period(a,u,'starter','fixture:'||a);
 assert reserve_allowance(a,u,'initial','initial',100,10)='reserved';
 assert reserve_allowance(a,u,'reply','reply',200,0)='reserved';
 assert reserve_allowance(a,u,'extra','first',1,0)='ALLOWANCE_EXHAUSTED';
 v:=founder_allowance_usage(a,u);
 assert v->>'subscriptionId'=r.id::text, 'New period must be visible within the activating statement';
 assert (select (x->>'remaining')::integer from jsonb_array_elements(v->'categories') x where x->>'category'='first')=0;
 assert settle_allowance(a,u,'reply','failed',0,0)='settled';
 assert reserve_allowance(a,u,'cost','ai',0,991)='SERVICE_LIMIT_REACHED';
 assert settle_allowance(a,u,'initial','uncertain',0,null)='settled';
 assert reserve_allowance(a,u,'extra','initial',1,0)='ALLOWANCE_EXHAUSTED';
 begin
  update usage_events set reserved_units=1 where startup_id=a and operation_key='initial';
  raise exception 'Reservation mutation accepted';
 exception when check_violation then null; end;
 update subscriptions set started_at=clock_timestamp()-interval '2 months',ends_at=clock_timestamp()-interval '1 month' where id=r.id;
 assert not (founder_allowance_usage(a,u)->>'active')::boolean;
 assert reserve_allowance(a,u,'expired','first',1,0)='SUBSCRIPTION_REQUIRED';
 s:=activate_paid_period(a,u,'growth','fixture:renew:'||a);
 assert settle_allowance(a,u,'initial','confirmed',100,10)='settled';
 assert settle_allowance(a,u,'initial','confirmed',100,10)='duplicate';
 assert (select subscription_id from usage_events where startup_id=a and operation_key='initial')=r.id;
 v:=founder_allowance_usage(a,u);
 assert v->>'subscriptionId'=s.id::text, 'Renewed period must be visible within the activating statement';
 assert (select (x->>'consumed')::integer from jsonb_array_elements(v->'categories') x where x->>'category'='initial')=0;
end $$;
rollback;
\echo PASS BC07-B accounting invariants
