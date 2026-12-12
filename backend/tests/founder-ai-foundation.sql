-- Runs transactionally on both the canonical and upgraded disposable databases.
begin;
do $$
declare
  sid uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); sub uuid:=gen_random_uuid();
  run uuid:=gen_random_uuid(); meta jsonb; receipt jsonb; before_retry jsonb;
  bad jsonb; value integer;
begin
  insert into startups(id) values(sid);
  insert into users(id,startup_id,name,email,password_hash) values(actor,sid,'AI fixture',actor||'@example.test','fixture');
  insert into subscriptions(id,startup_id,plan_code,status) values(sub,sid,'trial','active');
  meta:=jsonb_build_object('runId',run,'subscriptionId',sub,'workflow','outreach.generate',
    'provider','ollama','model','qwen3:4b','promptVersion','1.0');
  receipt:=jsonb_build_object('runId',run,'subscriptionId',sub,'inputTokens',3,'outputTokens',2,'totalTokens',5,'fallback',false);
  assert reserve_ai_run(sid,actor,'draft',meta,10)='limit';
  update subscriptions set ai_token_limit=0 where id=sub;
  assert reserve_ai_run(sid,actor,'draft',meta,10)='limit';
  update subscriptions set ai_token_limit=10 where id=sub;
  assert reserve_ai_run(sid,gen_random_uuid(),'draft',meta,10)='denied';
  assert reserve_ai_run(sid,actor,'draft',meta||jsonb_build_object('subscriptionId',gen_random_uuid()),10)='denied';
  foreach value in array array[null,-1,0] loop
    begin
      perform reserve_ai_run(sid,actor,'draft',meta,value);
      raise exception 'Accepted invalid real budget';
    exception when invalid_parameter_value then null; end;
  end loop;
  foreach bad in array array[meta-'runId',meta||'{"reservedTokens":0}',meta||'{"workflow":"other"}',meta||'{"runId":null}'] loop
    begin
      perform reserve_ai_run(sid,actor,'draft',bad,10);
      raise exception 'Accepted invalid metadata';
    exception when invalid_parameter_value then null; end;
  end loop;
  assert reserve_ai_run(sid,actor,'draft',meta,10)='reserved';
  assert reserve_ai_run(sid,actor,'draft',meta,10)='duplicate';
  meta:=meta||jsonb_build_object('runId',gen_random_uuid());
  assert reserve_ai_run(sid,actor,'second',meta,1)='limit';
  foreach bad in array array[receipt||'{"totalTokens":0}',receipt||'{"provider":"mock"}',
    receipt||jsonb_build_object('subscriptionId',gen_random_uuid()),receipt||jsonb_build_object('runId',gen_random_uuid())] loop
    begin
      perform finish_ai_run(sid,actor,'draft',bad,'failed',0);
      raise exception 'Accepted invalid receipt';
    exception when invalid_parameter_value then null; end;
  end loop;
  perform finish_ai_run(sid,actor,'draft',receipt,'uncertain',0);
  assert reserve_ai_run(sid,actor,'second',meta,1)='limit';
  begin
    perform finish_ai_run(sid,actor,'draft',receipt,'confirmed',5);
    raise exception 'Counted model tokens as business units';
  exception when invalid_parameter_value then null; end;
  begin
    perform finish_ai_run(sid,actor,'draft',receipt||'{"inputTokens":4,"totalTokens":6}','failed',0);
    raise exception 'Replaced a reported token count';
  exception when check_violation then null; end;
  perform finish_ai_run(sid,actor,'draft',receipt||'{"errorCode":"AI_INVALID_RESPONSE"}','failed',0);
  select ai_run into before_retry from usage_events where startup_id=sid and operation_key='draft';
  perform finish_ai_run(sid,actor,'draft',receipt||'{"errorCode":"AI_INVALID_RESPONSE"}','failed',0);
  assert (select count(*)=1 from usage_events where startup_id=sid and units=0 and outcome='failed'
    and ai_run=before_retry and ai_run->'receipt'->>'totalTokens'='5' and cost_inr is null);
  assert reserve_ai_run(sid,actor,'second',meta,6)='limit';
  assert reserve_ai_run(sid,actor,'second',meta,5)='reserved';
  receipt:=receipt||jsonb_build_object('runId',meta->>'runId');
  perform finish_ai_run(sid,actor,'second',receipt,'confirmed',1);
  assert (select sum(units)=1 from usage_events where startup_id=sid);
  meta:=meta||jsonb_build_object('provider','mock','model',null,'runId',gen_random_uuid());
  assert reserve_ai_run(sid,actor,'sample',meta,0)='reserved';
  receipt:=receipt||jsonb_build_object('runId',meta->>'runId','inputTokens',0,'outputTokens',0,'totalTokens',0);
  perform finish_ai_run(sid,actor,'sample',receipt,'confirmed',0);
  assert (select sum(units)=1 from usage_events where startup_id=sid);
  assert not has_function_privilege('authenticated','reserve_ai_run(uuid,uuid,text,jsonb,integer)','execute');
end $$;
rollback;
