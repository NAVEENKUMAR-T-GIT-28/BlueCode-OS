"""Admin integration checks for the disposable Windows validation harness."""
import base64
import hashlib
import hmac
import json
import time
import urllib.request
import urllib.error

def verify_admin(req,sql,users,password,secret,out,port,request_counts):
    login={'email':'admin@example.test','password':password}
    req('admin/auth/login',{**login,'password':'invalid'},status=401)
    token=req('admin/auth/login',login)['token']
    me=req('admin/auth/me',token=token)['user']
    req('admin/users',token=users[0][1],status=401)
    req('settings',token=token,status=401)
    req('admin/auth/register',{},token=token,status=404)
    def encode(data):
        return base64.urlsafe_b64encode(data).decode().rstrip('=')
    header,payload,_=token.split('.')
    for key,value in [('iss','invalid'),('aud','invalid'),('exp',int(time.time())-60)]:
        claims=json.loads(base64.urlsafe_b64decode(payload+'==='))
        claims[key]=value
        body=header+'.'+encode(json.dumps(claims).encode())
        signature=encode(hmac.new(secret.encode(),body.encode(),hashlib.sha256).digest())
        req('admin/users',token=body+'.'+signature,status=401)
    try:
        urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{port}/api/admin/users',headers={'Origin':'https://unauthorized.example.test','Authorization':'Bearer '+token}))
    except urllib.error.HTTPError as error:
        assert error.code==403
    else:
        raise AssertionError('Unexpected allowed origin')
    def get(path):
        return req('admin/'+path,token=token)
    people=get('users')
    assert len(people['data'])>=2 and 'password_hash' not in str(people)
    user_id=people['data'][0]['id']
    assert 'usage_last_30_utc_days' in get('users/'+user_id)['data']
    get('founder-audit')
    sid=people['data'][0]['startup_id']
    assert get('startups/'+sid)==get('workspaces/'+sid)
    for path in ['dashboard','dashboard/trends','dashboard/feature-usage','dashboard/recent-activity','users','startups','subscriptions','plans','activity','activity/summary','ai-usage','email-activity','prospect-activity/summary','providers','providers/hunter/usage','email-campaigns','followups/summary','reports/email','audit-events','system/status','startups/'+sid+'/report']:
        get(path)
    req('admin/users?pageSize=101',token=token,status=400)
    req('admin/dashboard?dateFrom=2026-02-30&dateTo=2026-03-01',token=token,status=400)
    q=lambda query:sql('canonical',query)
    q("insert into usage_events(startup_id,kind,units,cost_inr,created_at) select '"+sid+"','ai_prospect',1,0.01,'2020-01-01T00:00:00Z' from generate_series(1,1205)")
    q("insert into usage_events(startup_id,kind,units,created_at) values('"+sid+"','ai_prospect',13,'2020-01-02T00:00:00Z')")
    for role in ['anon','authenticated']:
        assert q("select has_function_privilege('"+role+"','admin_metrics(text,timestamptz,timestamptz,uuid)','execute') or has_function_privilege('"+role+"','admin_update_resource(uuid,uuid,text,uuid,jsonb,text)','execute') or has_table_privilege('"+role+"','admin_user_directory','select')")=='f'
    window='?dateFrom=2020-01-01&dateTo=2020-01-01&startupId='+sid
    measured=[]
    statements=["select admin_metrics('dashboard',current_date-interval '30 days',current_date+interval '1 day')",
                "select count(*) from users","select count(*) from startups",
                "select count(*) from startups where status='active'","select count(*) from startups where status='suspended'"]
    statements+=["select count(*) from subscriptions where status='"+v+"'" for v in ['active','trialing','expired','cancelled']]
    plans={s:json.loads(q('explain (analyze,buffers,format json) '+s))[0] for s in statements}
    (out/'summary-db-plans.json').write_text(json.dumps(plans,indent=2))
    baseline=get('dashboard')['data']
    for path,keys in [('users',['registered_founders','active_workspaces','suspended_workspaces','recorded_trials']),('startups',['registered_workspaces','active_workspaces','suspended_workspaces']),('workspaces',['registered_workspaces','active_workspaces','suspended_workspaces']),('subscriptions',['subscription_status_counts']),('reports',['registered_workspaces','initial_submissions','recorded_cost_inr'])]:
        expected={k:baseline['subscription_status_counts'].get('trialing',0) if k=='recorded_trials' else baseline[k] for k in keys}
        assert get(path+('/cards' if path=='reports' else '/summary'))['data']==expected
    for endpoint in ['dashboard','users/summary','startups/summary','workspaces/summary','subscriptions/summary','reports/cards','users?pageSize=3','ai-usage'+window+'&pageSize=3','providers']:
        before=len(request_counts)
        response=get(endpoint)
        measured.append({'endpoint':endpoint,'PostgREST_requests_including_auth':len(request_counts)-before,'json_payload_bytes':len(json.dumps(response,separators=(',',':'),ensure_ascii=False).encode())})
    (out/'admin-performance.json').write_text(json.dumps(measured,indent=2))
    recorded=get('ai-usage/summary'+window)['data']
    assert recorded['research_units']==1205 and recorded['recorded_cost_inr']==12.05,recorded
    first=get('ai-usage'+window+'&pageSize=3')
    second=get('ai-usage'+window+'&pageSize=3&page=2')
    assert first['pagination']['total']==1205 and not {r['id'] for r in first['data']}.intersection(r['id'] for r in second['data'])
    req('admin/startups/'+sid+'/status',{'status':'suspended'},token,'PATCH')
    req('admin/startups/'+sid+'/status',{'status':'active'},token,'PATCH')
    subscription=get('startups/'+sid+'/subscriptions')['data'][0]
    req('admin/subscriptions/'+subscription['id'],{'planCode':subscription['plan_code']},token,'PATCH')
    q("create function fixture_fail_audit() returns trigger language plpgsql as $$begin raise exception 'fixture';end$$; create trigger fixture_fail before insert on admin_audit_events for each row execute function fixture_fail_audit()")
    req('admin/startups/'+sid+'/status',{'status':'suspended'},token,'PATCH',500)
    assert get('startups/'+sid)['data']['status']=='active'
    q('drop trigger fixture_fail on admin_audit_events')
    assert get('exports/users?pageSize=1')['pagination']['total']==people['pagination']['total']
    assert q("select count(*) from admin_audit_events where action='admin.export.page'")=='1'
    q("insert into hunter_requests(startup_id,operation,reported_credits,requested_at) values('"+sid+"','fixture',2,'2020-01-01T01:00Z'),('"+sid+"','fixture',null,'2020-01-01T01:00Z')")
    h=get('providers'+window)['data']
    assert h['hunter_requests']==2 and h['reported_hunter_credits']==2 and h['requests_reporting_credits']==1
    q("insert into mail_messages(startup_id,request_key,submission,sender,recipient,subject,created_at) values('"+sid+"','outreach:fixture','SUBMITTED','a','b','fixture','2020-01-01T02:00Z')")
    email=get('email-activity/summary'+window)['data']
    assert email['initial_submissions']==1 and email['followup_submissions']==0 and email['recorded_delivery_events']==0
    second_token=req('admin/auth/login',login)['token']
    second_id=req('admin/auth/me',token=second_token)['user']['sessionId']
    req('admin/auth/sessions/'+second_id,token=token,method='DELETE',status=204)
    req('admin/users',token=second_token,status=401)
    q("update admin_users set is_active=false where id='"+me['id']+"'")
    req('admin/users',token=token,status=401)
    q("update admin_users set is_active=true where id='"+me['id']+"'")
    q("update admin_sessions set expires_at=now()-interval '1 second' where id='"+me['sessionId']+"'")
    req('admin/users',token=token,status=401)
    token=req('admin/auth/login',login)['token']
    req('admin/auth/logout',{},token)
    req('admin/users',token=token,status=401)
    plan=q("explain(analyze,buffers) select sum(units),sum(cost_inr) from usage_events where startup_id='"+sid+"' and created_at>='2020-01-01T00:00Z' and created_at<'2020-01-02T00:00Z'")
    (out/'admin-query-plan.txt').write_text(plan,encoding='utf8')
    (out/'admin-integration.txt').write_text('Passed login, credential rejection, JWT and session checks, realm and origin isolation, safe projections, workspace aliases, 1205-row counts, stable pages, UTC boundaries, atomic mutations and forced audit rollback.',encoding='utf8')
