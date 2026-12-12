"""APP-01 checks for the disposable Founder Windows harness."""
import json
import re
import secrets
from pathlib import Path


def founder_consents():
    manifest = Path('frontend/src/legalDocuments.js').read_text(encoding='utf8')
    docs = [json.loads(row + '}') for row in re.findall(r'^({.*?), "html":', manifest, re.M)]
    assert len(docs) == 4
    at = '2026-12-12T00:00:00Z'
    return [dict(documentId=d['id'], documentTitle=d['title'], version=d['version'], sha256=d['sha256'],
                 openedAt=at, readAt=at, acceptedAt=at, accepted=True) for d in docs]


def apply_app01_to_populated_database(query):
    legacy=[dict(documentId=d,documentTitle=d.upper(),version='demo-2026-11-06',accepted=True)
            for d in ('terms','privacy','ai','email')]
    query("select id from register_startup_user('Legacy','legacy@example.test','fixture',now()+interval '15 days','"
          +json.dumps(legacy)+"'::jsonb)")
    tables=['startups','users','subscriptions','mailbox_connections','legal_acceptances']
    def fingerprint(table):
        return query(f"select md5(string_agg(to_jsonb(t)::text,',' order by to_jsonb(t)::text)) from {table} t")
    before=list(map(fingerprint,tables))
    query(Path('backend/sql-upgrades/20261212_app01_registration.sql').read_text(encoding='utf8'))
    assert list(map(fingerprint,tables))==before
    assert query("select count(*) from legal_acceptances where document_id='ai' and document_version='demo-2026-11-06'")=='1'
    print('Upgrade preserved every stored field across all five populated registration tables.',flush=True)


def verify_registration(req, sql, run, legacy=False):
    query = lambda statement: sql('canonical', statement)
    counts = lambda: query("select (select count(*) from startups),(select count(*) from users),"
                           "(select count(*) from subscriptions),(select count(*) from legal_acceptances),"
                           "(select count(*) from mailbox_connections)")
    current = founder_consents()
    pw = secrets.token_hex(16)
    payload = dict(name='APP-01 Founder', email='app01@example.test', password=pw, legalConsents=current)
    digest = run(['node','-e',"process.stdout.write(require('./backend/node_modules/bcryptjs').hashSync(process.argv[1],4))",pw])
    query("insert into admin_users(name,email,password_hash) values('Fixture','operator@example.test','"+digest+"')")
    admin = req('admin/auth/login',dict(email='operator@example.test',password=pw))['token']
    path = 'admin/document-acceptance-logs'
    req(path,status=401)
    # A stored historical title must survive even if the current manifest has another name.
    query("""with s as (insert into startups default values returning id),
          u as (insert into users(startup_id,name,email,password_hash) select id,'Former','former@example.test','fixture' from s returning id,startup_id)
          insert into legal_acceptances(startup_id,user_id,document_id,document_title,document_version,accepted,session_id)
          select startup_id,id,'ai','Original AI agreement','demo-2026-11-06',true,gen_random_uuid() from u""")
    history = req(path,token=admin)['data']
    assert any(r['document_id']=='ai' and r['document_title']=='Original AI agreement'
               and r['document_version']=='demo-2026-11-06' for r in history)
    before = counts()
    for invalid in [current[:-1],current[:3]+[current[0]],
                    *[[{**current[0],**patch}]+current[1:] for patch in
                      [dict(accepted=False),dict(documentId='ai'),dict(version='demo-2026-11-06')]]]:
        req('auth/register',{**payload,'legalConsents':invalid},status=400)
        assert counts()==before
    print('Five invalid API payloads rejected without partial writes. Authenticated Admin read original historical title and version.',flush=True)
    if legacy:
        assert "'demo-2026-11-06'" in query("select pg_get_functiondef('register_startup_user(text,text,text,timestamptz,jsonb,text,text)'::regprocedure)")
        req('auth/register',payload,status=500)
        assert counts()==before
        print('Existing RPC rejected current payload after application validation; zero partial writes.',flush=True)
        return
    # Call the RPC directly so Zod cannot mask a database contract regression.
    before_sql = counts()
    bad_inputs = [[],None,{},current[:-1],current+[current[0]],current[:3]+[current[0]]]
    for patch in [dict(accepted=False),dict(accepted='true'),dict(documentId='ai'),dict(version='1.1'),
                  dict(documentTitle='other'),dict(sha256='invalid'),dict(readAt='tomorrow'),dict(acceptedAt=None)]:
        bad_inputs.append([{**current[0],**patch},*current[1:]])
    for invalid in bad_inputs:
        consents=json.dumps(invalid).replace("'","''")
        query(f"""do $$ begin
            perform register_startup_user('Invalid','invalid@example.test','fixture',now(),'{consents}'::jsonb);
            raise exception 'Unexpected registration success';
          exception when invalid_parameter_value then null; end $$""")
        assert counts()==before_sql
    # Invalid inet fails during the last insert, after creating the workspace, user, trial and mailboxes.
    consents=json.dumps(current).replace("'","''")
    query(f"""do $$ begin
        perform register_startup_user('Rollback','rollback@example.test','fixture',now(),'{consents}'::jsonb,'invalid-ip');
        raise exception 'Expected last-insert failure';
      exception when invalid_text_representation then null; end $$""")
    assert counts()==before_sql
    result=req('auth/register',payload,status=201)
    assert set(result)=={'user','token'} and set(result['user'])=={'id','startupId','name','email','role'}
    assert [int(a)-int(b) for a,b in zip(counts().split('|'),before.split('|'))]==[1,1,1,4,2]
    sid=result['user']['startupId']
    assert query("select plan_code,status from subscriptions where startup_id='"+sid+"'")=='trial|trialing'
    assert query("select provider,connected from mailbox_connections where startup_id='"+sid+"' order by provider")=='google|f\nmicrosoft|f'
    login=req('auth/login',{'email':payload['email'],'password':pw})
    assert set(login)=={'user','token'} and login['user']==result['user']
    assert req('auth/me',token=login['token'])['user']==result['user']
    records=req(path+'?startupId='+sid,token=admin)['data']
    assert {(r['document_id'],r['document_title'],r['document_version']) for r in records}=={
        (d['documentId'],d['documentTitle'],d['version']) for d in current}
    assert all(set(r)=={'id','startup_id','user_id','document_id','document_title','document_version','accepted_at'} for r in records)
    success=counts()
    req('auth/register',payload,status=409)
    assert counts()==success
    print('Registration, Founder login, Admin projection, two mailboxes, duplicate 409, 14 invalid RPC payloads and late-insert rollback passed.',flush=True)
