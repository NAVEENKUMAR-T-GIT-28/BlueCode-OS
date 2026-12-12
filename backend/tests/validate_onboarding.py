"""APP-02 disposable API and Chrome scenarios for validate-founder-windows.py."""
from concurrent.futures import ThreadPoolExecutor
import json
from validate_registration import founder_consents, verify_registration


def verify_onboarding(req, sql, run):
    verify_registration(req,sql,run)
    password='Synthetic-test-1!'
    def register(label):
        email=label.lower()+'@example.test'
        return req('auth/register',dict(name=label,email=email,password=password,legalConsents=founder_consents()),status=201)
    a,b=register('Onboard'),register('Browser')
    token=a['token']
    sid=a['user']['startupId']
    nav=lambda:req('auth/me?view=founder',token=token)['navigation']
    profile='startup?view=founder'
    company=dict(companyName='Profile Inc',industry='Other',customIndustry='Robotics',country='India',
                 businessAddress='17 Test Road',companySize='11–50 employees',website='https://example.test',
                 product='A product',problemSolved='A problem',setupComplete=True)
    account=dict(name='Actual Founder',mobileNumber='+44 7012345678',contactEmail='contact@example.test',designation='Director')
    criteria=dict(name='Custom profile',industries=['Retail','Custom Industry','  Retail '],roles=['CEO','Custom Role'],
                  company_size='20–40',pain_points='Operational delays',geography='India',target_company_types='Independent stores',
                  objective='Book Qualified Discovery Conversations')
    booking='https://example.test/meet'
    assert not nav()['setupComplete']
    req(profile,{'startup':dict(company,product='  '),'account':account},token,'PATCH',400)
    req(profile,{'startup':dict(company,senderEmail='x@example.test'),'account':account},token,'PATCH',400)
    assert req(profile,token=token)['account']['name']=='Onboard'
    # Force a late failure in the existing atomic profile RPC, after the startup update.
    sql('canonical',"""create function fixture_reject_account() returns trigger language plpgsql as $$
        begin raise exception 'synthetic account failure'; end $$;
        create trigger fixture_account_failure before update of designation on users
        for each row when (new.designation='Fixture failure') execute function fixture_reject_account()""")
    req(profile,{'account':dict(account,designation='Fixture failure'),'startup':company},token,'PATCH',500)
    untouched=req(profile,token=token)
    assert not untouched['setupComplete'] and untouched['startup']['companyName']!=company['companyName']
    req(profile,{'account':account,'startup':company},token,'PATCH')
    saved=req(profile,token=token)
    assert all(saved['startup'][key]==value for key,value in company.items() if key!='setupComplete')
    assert all(saved['account'][key]==value for key,value in account.items()) and saved['account']['email']=='onboard@example.test'
    assert not saved['documents'] and not saved['startup']['senderEmail'] and not saved['startup']['portfolioUrl']
    assert nav()['setupComplete'] and not nav()['onboardingComplete']
    req(profile,{'startup':{'bookingUrl':booking}},token,'PATCH',409)
    for key,value in [('industries',[]),('roles',[' ']),('company_size',''),('geography',3),('pain_points',' '),('name','')]:
        req('icp',dict(criteria,**{key:value}),token,'PUT',400)
    with ThreadPoolExecutor(max_workers=4) as pool:
        drafts=list(pool.map(lambda _:req('icp',criteria,token,'PUT')['icp'],range(4)))
    assert len({r['id'] for r in drafts})==1
    read=req('icp?view=founder',token=token)
    draft=read['icp']
    assert draft['industries']==['Retail','Custom Industry'] and draft['roles']==criteria['roles']
    for k in ['name','company_size','geography','target_company_types','pain_points']: assert draft[k]==criteria[k]
    assert read['startup']['product']==company['product'] and read['startup']['problemSolved']==company['problemSolved']
    assert req('icp?view=founder',token=b['token'])['icp'] is None
    req('icp/approve',{},b['token'],status=409)
    sql('canonical',"update icps set roles='{}' where startup_id='"+sid+"'")
    req('icp/approve',{},token,status=400)
    revised=req('icp',criteria,token,'PUT')['icp']
    req('icp/approve',{'updated_at':draft['updated_at']},token,status=409)
    approved=req('icp/approve',{'updated_at':revised['updated_at']},token)['icp']
    assert approved['approved_at'] and approved['is_approved']
    req(profile,{'startup':{'bookingUrl':'http://example.test/meet'}},token,'PATCH',400)
    req(profile,{'startup':{'bookingUrl':booking}},token,'PATCH')
    assert nav()['onboardingComplete']
    req('icp',dict(criteria,name='Revised'),token,'PUT')
    assert not nav()['onboardingComplete']
    req('icp/approve',{},token)
    token=req('auth/login',dict(email='onboard@example.test',password=password))['token']
    assert nav()['onboardingComplete'] and req('settings',token=token)['bookingUrl']==booking
    dashboard=req('dashboard?view=founder',token=token)
    assert all(v==0 for v in dashboard['counts'].values()) and dashboard['subscription']['status']=='trialing'
    assert dashboard['priorityProspects']==[] and sql('canonical',"select count(*) from usage_events where startup_id='"+sid+"'")=='0'
    # Admin login fixture owned by the APP-01 regression uses a random password;
    # create a second isolated operator for directory agreement checks.
    digest=run(['node','-e',"process.stdout.write(require('./backend/node_modules/bcryptjs').hashSync(process.argv[1],4))",password])
    sql('canonical',"insert into admin_users(name,email,password_hash) values('Verifier','verify@example.test','"+digest+"')")
    admin=req('admin/auth/login',dict(email='verify@example.test',password=password))['token']
    for path in ['users','startups','workspaces','subscriptions','document-acceptance-logs']:
        result=req('admin/'+path+'?startupId='+sid,token=admin)['data']
        assert len(result)==(4 if path=='document-acceptance-logs' else 1),path
        assert all('password_hash' not in row for row in result)
    print('APP-02 API round trips, stage guards, concurrent saves, stale approval, reapproval, isolation, dashboard and Admin directories passed.',flush=True)
    return ('Browser',b['token'],b['user']['startupId'],'browser@example.test')


def verify_browser(call,js,until,origin,user,password,evidence):
    visit=lambda path:call('Page.navigate',{'url':origin+path})
    def field(selector,value):
        until('!!document.querySelector('+json.dumps(selector)+')')
        js("""(()=>{const el=document.querySelector(%s);Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,%s);
          el.dispatchEvent(new Event('input',{bubbles:true}));})()"""%(json.dumps(selector),json.dumps(value)))
    def submit(): js("document.querySelector('form').requestSubmit()")
    def step(path): until('location.pathname==='+json.dumps(path))
    visit('/login')
    field('input[type=email]',user[3]);field('input[type=password]',password);submit()
    step('/startup-setup')
    visit('/dashboard');step('/startup-setup')
    field('input[placeholder="e.g. Acme Technologies"]','Browser company')
    field('textarea[rows="3"][required]','Browser product')
    field('textarea[rows="2"][required]','Browser problem')
    submit();step('/icp-builder')
    field('#profile-name','Browser criteria')
    field('[aria-label="Additional target industries"]','Tech, Robotics')
    field('[aria-label="Additional decision-maker roles"]','Founder, Buyer')
    field('#target-company-size','25 staff')
    field('#target-company-types','Specialist firms')
    field('textarea[required]','Manual work')
    submit();step('/icp-review')
    call('Page.reload',{});until("document.body.innerText.includes('Specialist firms') && document.body.innerText.includes('Browser product')")
    js("Array.from(document.querySelectorAll('button')).find(x=>x.innerText.includes('Edit criteria')).click()")
    until("document.querySelector('#profile-name')?.value==='Browser criteria'")
    submit();step('/icp-review')
    until("Array.from(document.querySelectorAll('button')).some(x=>x.innerText.includes('Approve ICP'))")
    js("Array.from(document.querySelectorAll('button')).find(x=>x.innerText.includes('Approve ICP')).click()")
    step('/booking-setup');visit('/dashboard');step('/booking-setup')
    field('#booking-url','https://example.test/browser-booking');submit();step('/dashboard')
    until("document.body.innerText.includes('Browser criteria') && document.body.innerText.includes('Welcome, Browser')")
    visit('/settings');until("Array.from(document.querySelectorAll('input')).some(e=>e.value==='https://example.test/browser-booking')")
    js("Array.from(document.querySelectorAll('button')).find(e=>e.innerText.trim()==='Log out').click()")
    step('/login')
    field('input[type=email]',user[3]);field('input[type=password]',password);submit()
    step('/dashboard');until("document.body.innerText.includes('Browser criteria')")
    assert not any(e['path'].startswith('workspace') or e['method'] in ['PUT','POST','PATCH'] and e.get('status',200)>=400 for e in evidence)
    print('Chrome verified direct guards, startup setup, ICP review refresh/edit, approval, booking, dashboard and settings hydration.',flush=True)
