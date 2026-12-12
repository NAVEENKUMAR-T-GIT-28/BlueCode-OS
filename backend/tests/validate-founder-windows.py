from pathlib import Path
import tempfile,subprocess,os,secrets,socket,re,json,hashlib
root=Path.cwd(); sup=root/'backend/supabase'; out=Path(os.environ.get('BLUECODE_VALIDATION_OUTPUT', root/'docs'/'validation'/'evidence'/'local-run'))
out.mkdir(parents=True,exist_ok=True)
base=Path(tempfile.mkdtemp(prefix='bluecode-db-')); cluster=base/'cluster'; pw=base/'pw'
password=secrets.token_hex(24);pw.write_text(password)
env={**os.environ,'PGPASSWORD':password,'PGCLIENTENCODING':'UTF8','PGCONNECT_TIMEOUT':'3'}
def run(args,sql=None):
 r=subprocess.run(args,input=sql,text=True,encoding='utf8',errors='replace',capture_output=True,env=env,timeout=120)
 if r.returncode: raise RuntimeError(str(args[0])+': '+r.stderr[-1800:]+r.stdout[-300:])
 return r.stdout.strip()
run(['initdb','-D',str(cluster),'-U','fixture_owner','--encoding=UTF8','--no-locale','--auth=scram-sha-256','--pwfile='+str(pw)]);pw.unlink()
sock=socket.socket();sock.bind(('127.0.0.1',0));port=str(sock.getsockname()[1]);sock.close()
conn=['-h','127.0.0.1','-p',port,'-U','fixture_owner']
def sql(db,s):
 return run(['psql','-X','-qAt','-v','ON_ERROR_STOP=1',*conn,'-d',db],s)
def local(s):
 return re.sub(r"(?im)^(create extension if not exists pg_cron;|select cron.schedule\('hunter-retention'.*;)\s*$",'',s)
subprocess.run(['pg_ctl','-D',str(cluster),'-l',str(base/'pg.log'),'-o','-h 127.0.0.1 -p '+port,'-w','start'],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,check=True,timeout=70)
print('Disposable PostgreSQL started',flush=True)
import time,urllib.request as http, urllib.error,base64,hmac,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from contextlib import ExitStack
def portnum():
 with socket.socket() as s:
  s.bind(('127.0.0.1',0));return s.getsockname()[1]
def exercise():
 secret=secrets.token_hex(32);rp=portnum();ap=portnum();vp=portnum(); proxyport=portnum()
 def b64(raw):return base64.urlsafe_b64encode(raw).rstrip(b'=')
 msg=b64(b'{"alg":"HS256","typ":"JWT"}')+b'.'+b64(b'{"role":"service_role"}')
 service=(msg+b'.'+b64(hmac.digest(secret.encode(),msg,'sha256'))).decode()
 request_counts=[]
 class Proxy(BaseHTTPRequestHandler):
  def forward(self):
   if not self.path.startswith('/rest/v1/'):return self.send_error(404)
   request_counts.append(self.command)
   payload=self.rfile.read(int(self.headers['Content-Length'])) if self.headers.get('Content-Length') else None
   req=http.Request(f'http://127.0.0.1:{rp}'+self.path[8:],data=payload,method=self.command,headers={k:v for k,v in self.headers.items() if k.lower() not in ('host','connection')})
   try:r=http.urlopen(req,timeout=6)
   except urllib.error.HTTPError as e:r=e
   with r:
    self.send_response(r.status)
    for k,v in r.headers.items():
     if k.lower() in ['content-type','content-range','location','preference-applied']:self.send_header(k,v)
    self.end_headers();self.wfile.write(r.read())
  do_GET=do_HEAD=do_POST=do_PATCH=do_PUT=do_DELETE=forward
  def log_message(self,*a):pass
 def req(path,body=None,token=None,method=None,status=200):
  h={'Content-Type':'application/json'}
  if token:h['Authorization']='Bearer '+token
  request=http.Request(f'http://127.0.0.1:{ap}/api/'+path,data=json.dumps(body).encode() if body is not None else None,headers=h,method=method)
  try:r=http.urlopen(request,timeout=10)
  except urllib.error.HTTPError as e:r=e
  with r:
   data=r.read();assert r.status==status,(path,r.status,data[:300]);return json.loads(data) if data else {}
 def ready(url):
  for _ in range(100):
   try:
    with http.urlopen(url,timeout=1):return
   except OSError:time.sleep(.15)
  raise RuntimeError('Loopback service did not become ready: '+url)
 with ExitStack() as stack:
  def start(args,extra,cwd=None):
   proc=subprocess.Popen(args,cwd=cwd,env={**env,**extra},stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
   def stop():
    if proc.poll() is None:proc.terminate();proc.wait(timeout=15)
   stack.callback(stop)
  start([os.environ.get('POSTGREST_BIN','postgrest')],{'PGRST_DB_URI':f'postgresql://fixture_owner:{password}@127.0.0.1:{port}/canonical','PGRST_DB_SCHEMAS':'public','PGRST_DB_ANON_ROLE':'anon','PGRST_JWT_SECRET':secret,'PGRST_SERVER_PORT':str(rp),'PGRST_SERVER_HOST':'127.0.0.1'})
  ready(f'http://127.0.0.1:{rp}/')
  proxy=ThreadingHTTPServer(('127.0.0.1',proxyport),Proxy);threading.Thread(target=proxy.serve_forever,daemon=True).start();stack.callback(proxy.shutdown)
  admin_port=portnum();admin_secret=secrets.token_hex(32)
  testenv={'ADMIN_JWT_SECRET':admin_secret,'ADMIN_CORS_ORIGINS':f'http://127.0.0.1:{admin_port}','API_RATE_LIMIT':'1500','SUPABASE_URL':f'http://127.0.0.1:{proxyport}','SUPABASE_SERVICE_ROLE_KEY':service,'JWT_SECRET':secret,'RUN_DB_INTEGRATION':'true','NODE_ENV':'test'}
  start(['node','--input-type=module','-e',"import {createApp} from './src/app.js';createApp({nodeEnv:'test',corsOrigins:[]}).listen("+str(ap)+",'127.0.0.1')"],testenv,root/'backend')
  ready(f'http://127.0.0.1:{ap}/api/health'); ready(f'http://127.0.0.1:{ap}/api/ready')
  if os.environ.get('APP02_CHECK'):
   from validate_onboarding import verify_onboarding
   browser_user=verify_onboarding(req,sql,run)
   if os.environ['APP02_CHECK']=='fresh':
    start(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(vp),'--strictPort'],{'VITE_USE_MOCK':'false','VITE_API_URL':f'http://127.0.0.1:{ap}/api'},root/'frontend')
    ready(f'http://127.0.0.1:{vp}/')
    browser_checks(stack,start,vp,ap,[browser_user],'Synthetic-test-1!',req,None,None)
   return
  if os.environ.get('APP01_REGISTRATION_CHECK'):
   from validate_registration import verify_registration
   verify_registration(req,sql,run,legacy=os.environ['APP01_REGISTRATION_CHECK']=='pre-migration')
   return
  r=subprocess.run(['node','--test','tests/*.test.js'],cwd=root/'backend',env={**env,**testenv},capture_output=True,text=True,encoding='utf8',timeout=40);(out/'backend-tests.txt').write_text(r.stdout+r.stderr,encoding='utf8');assert r.returncode==0,'Database regression failed'
  print('Real PostgREST readiness and tenant repository test passed',flush=True)
  users=[];pw='Synthetic-test-1!'
  for label in ['Alpha','Bravo']:
   email=label.lower()+'@example.test'
   from validate_registration import founder_consents
   legal=founder_consents()
   u=req('auth/register',{'name':label,'email':email,'password':pw,'legalConsents':legal},status=201);t=u['token'];sid=u['user']['startupId']
   req('startup?view=founder',{'account':{'name':label},'startup':{'companyName':label,'product':'Product','problemSolved':'Problem','setupComplete':True}},t,'PATCH')
   req('icp',{'name':label,'industries':['Tech'],'roles':['CEO'],'company_size':'small','pain_points':'Growth','geography':'India'},t,'PUT');req('icp/approve',{},t)
   req('startup?view=founder',{'startup':{'bookingUrl':'https://example.test/book'}},t,'PATCH')
   pid=sql('canonical',"insert into prospects(startup_id,company,client_ref,icp_fit_score) values('"+sid+"','"+label+" Company','"+label+"-ref',91) returning id").splitlines()[0]
   sql('canonical',"insert into prospect_signals(startup_id,prospect_id,signal_type,description) values('"+sid+"','"+pid+"','trigger','"+label+" evidence');insert into decision_makers(startup_id,prospect_id,name) values('"+sid+"','"+pid+"','"+label+" contact')")
   users.append((label,t,pid,email))
  for idx,(label,t,pid,email) in enumerate(users):
   other,_,otherid,_=users[1-idx]
   for path in ['dashboard?view=founder','prospects?view=founder&priority=Hot,High','leads','pipeline','decision-makers','next-best-action','plans','follow-ups?view=all','reports','settings','usage','outreach/approval-status','prospects/'+pid+'?view=founder']:
    result=req(path,token=t);assert other+' Company' not in str(result) and other+' evidence' not in str(result) and other+' contact' not in str(result),path
   req('prospects/'+otherid+'?view=founder',token=t,status=404);req('prospect-reference?ref='+other+'-ref',token=t,status=404)
   req('prospects/'+otherid,{'company':'denied'},t,'PATCH',404)
   draft=req('outreach',{'prospect_id':pid},t,status=201)['outreach']
   draftpath='outreach/'+draft['id']
   req(draftpath,{'subject':'Synthetic','body':'Draft only'},t,'PATCH')
   req(draftpath,{'status':'approved'},t,'PATCH')
   assert req(draftpath,token=t)['outreach']['status']=='approved'
   req(draftpath,token=users[1-idx][1],status=404)
   req('outreach/sample-drafts',token=t,status=501);req('outreach/batches',token=t,status=501)
   assert req('prospect-reference?ref='+label+'-ref',token=t)['id']==pid
   req('prospects?view=founder&limit=101',token=t,status=400)
   req('prospects?view=founder&priority=Fake',token=t,status=400)
   assert req('prospects?view=founder&q='+other,token=t)['pagination']['total']==0
   assert req('prospects?view=founder&limit=1&page=2',token=t)['data']==[]
   req('settings',{'startup':{'bookingUrl':''}},t,'PATCH',400)
   req('settings',{'startup':{'bookingUrl':'http://example.test'}},t,'PATCH',400)
   req('documents',{'id':'demo-doc','name':'note.txt','category':'Other Supporting Document','type':'text/plain','size':1,'dataUrl':'data:text/plain;base64,QQ=='},t,status=201)
   did=req('documents',token=t)['documents'][0]['id']
   req('documents/'+did,token=users[1-idx][1],status=404)
   assert req('documents/'+did,token=t)['document']['dataUrl'].endswith('QQ==')
   req('documents/'+did,token=t,method='DELETE',status=204)
   req('icp',{'name':'Revised','industries':['Tech'],'roles':['CEO'],'company_size':'small','pain_points':'Growth','geography':'India'},t,'PUT')
   assert req('icp?view=founder',token=t)['icp']['is_approved']==False
   req('icp/approve',{},t)
  print('Two-Founder real endpoint read, write, reference and child ownership checks passed',flush=True)
  built=base/'dist'
  subprocess.run(['node','node_modules/vite/bin/vite.js','build','--outDir',str(built)],cwd=root/'frontend',env={**env,'VITE_API_URL':f'http://127.0.0.1:{ap}/api','VITE_USE_MOCK':'false'},stdout=subprocess.DEVNULL,check=True)
  start(['node','node_modules/vite/bin/vite.js','preview','--outDir',str(built),'--host','127.0.0.1','--port',str(vp),'--strictPort'],{'VITE_API_URL':f'http://127.0.0.1:{ap}/api','VITE_USE_MOCK':'false'},root/'frontend')
  ready(f'http://127.0.0.1:{vp}/')
  import sys
  sys.dont_write_bytecode=True
  sql('canonical',"insert into campaign_templates(startup_id,founder_id,cycle,subject,body) select startup_id,id,now(),'Synthetic campaign','Fixture' from users limit 1")
  sql('canonical',"insert into usage_events(startup_id,kind,units,cost_inr,created_at) select s.id,'email_draft',i,i*0.05,now()-i*interval '1 day' from startups s cross join generate_series(1,7) i")
  from validate_admin import verify_admin
  admin_pw=secrets.token_hex(18)
  digest=run(['node','-e',"process.stdout.write(require('./backend/node_modules/bcryptjs').hashSync(process.argv[1],4))",admin_pw])
  sql('canonical',"insert into admin_users(name,email,password_hash) values('Synthetic Admin','admin@example.test','"+digest+"')")
  verify_admin(req,sql,users,admin_pw,admin_secret,out,ap,request_counts)
  admin_env={'VITE_ADMIN_API_URL':f'http://127.0.0.1:{ap}/api/admin'}
  admin_build=base/'admin-dist'
  subprocess.run(['node','node_modules/vite/bin/vite.js','build','--outDir',str(admin_build)],cwd=root/'admin',env={**env,**admin_env},stdout=subprocess.DEVNULL,check=True)
  start(['node','node_modules/vite/bin/vite.js','preview','--outDir',str(admin_build),'--host','127.0.0.1','--port',str(admin_port),'--strictPort'],admin_env,root/'admin')
  ready(f'http://127.0.0.1:{admin_port}/')
  browser_checks(stack,start,vp,ap,users,pw,req,admin_port,admin_pw)
  subprocess.run(['node','tests/db03-disposable.mjs'],cwd=root/'backend',env={**env,**testenv},check=True,timeout=40)
  # Run the actual seed CLI twice, with only the disposable service credentials.
  seedenv={**env,**testenv,'DOTENV_CONFIG_PATH':str(base/'no-dotenv'),'DEMO_USER_EMAIL':'db02@example.test','DEMO_USER_PASSWORD':secrets.token_hex(16),
           'ADMIN_USER_EMAIL':'db02-admin@example.test','ADMIN_USER_PASSWORD':secrets.token_hex(16)}
  req('auth/register',dict(name='DB02 Fixture',email=seedenv['DEMO_USER_EMAIL'],password=seedenv['DEMO_USER_PASSWORD'],legalConsents=founder_consents()),status=201)
  for _ in range(2):
   subprocess.run(['node','scripts/seed-demo.js'],cwd=root/'backend',env=seedenv,check=True,timeout=30)
  seed_sid=sql('canonical',"select startup_id from users where email='db02@example.test'")
  assert sql('canonical',"select count(*) from prospects where startup_id='"+seed_sid+"'")=='1'
  assert sql('canonical',"select count(*) from usage_events where startup_id='"+seed_sid+"'")=='0'
  print('Repeated development seed CLI passed.',flush=True)

def browser_checks(stack,start,vp,ap,users,pw,req,admin_port,admin_pw):
 import websocket
 dp=portnum(); origin=f'http://127.0.0.1:{vp}'; api=f'http://127.0.0.1:{ap}/api/'
 chrome=Path(os.environ['ProgramFiles'])/'Google/Chrome/Application/chrome.exe'
 start([str(chrome),'--headless=new','--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check','--remote-allow-origins=*','--remote-debugging-port='+str(dp),'--user-data-dir='+str(base/'chrome'),'about:blank'],{})
 for _ in range(80):
  try:
   with http.urlopen(f'http://127.0.0.1:{dp}/json/list') as r:target=next(t for t in json.load(r) if t['type']=='page');break
  except OSError:time.sleep(.15)
 ws=websocket.create_connection(target['webSocketDebuggerUrl'],timeout=15,suppress_origin=True);stack.callback(ws.close);seq=0;requests={};evidence=[]
 def call(method,params={}):
  nonlocal seq
  seq+=1;ws.send(json.dumps(dict(id=seq,method=method,params=params)))
  while True:
   m=json.loads(ws.recv());event=m.get('method');p=m.get('params',{})
   if event=='Runtime.exceptionThrown':print('Browser error:',p['exceptionDetails'].get('exception',{}).get('description','')[:600],flush=True)
   if event=='Network.requestWillBeSent' and p['request']['url'].startswith(api):
    requests[p['requestId']]={'path':p['request']['url'][len(api):],'method':p['request']['method']}
   if event=='Network.responseReceived' and p['requestId'] in requests:requests[p['requestId']]['status']=p['response']['status']
   if event=='Network.loadingFinished' and p['requestId'] in requests:
    evidence.append({**requests.pop(p['requestId']),'bytes':p['encodedDataLength']})
   if event=='Network.loadingFailed' and p['requestId'] in requests:
    evidence.append({**requests.pop(p['requestId']),'cancelled':bool(p.get('canceled')),'error':p['errorText']})
   if m.get('id')==seq:return m.get('result',{})
 def js(expr):return call('Runtime.evaluate',{'expression':expr,'awaitPromise':True,'returnByValue':True}).get('result',{}).get('value')
 def until(expr):
  for _ in range(300):
   if js(expr):return
   time.sleep(.12)
  raise RuntimeError('Browser condition timed out: '+expr+' location='+str(js('location.pathname'))+' text='+str(js('document.body.innerText.slice(0,180)')))
 call('Network.enable');call('Page.enable');call('Runtime.enable')
 try:
  if os.environ.get('APP02_CHECK'):
   from validate_onboarding import verify_browser
   verify_browser(call,js,until,origin,users[0],pw,evidence)
   return
  for label,t,pid,email in users:
   call('Page.navigate',{'url':origin+'/login'});until("document.querySelector('input[type=password]') !== null")
   js("""(()=>{let set=(el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))};set(document.querySelector('input[type=email]'),"""+json.dumps(email)+");set(document.querySelector('input[type=password]'),"+json.dumps(pw)+");document.querySelector('form').requestSubmit()})()")
   until("location.pathname==='/dashboard' && document.body.innerText.includes("+json.dumps(label)+")")
   for path,expected in [('pipeline','pipeline?'),('next-best-action','next-best-action'),('plans-pricing','plans'),('outreach','outreach?'),('prospects','prospects?'),('leads','leads?'),('decision-makers','decision-makers?'),('prospects/'+pid,'prospects/'+pid+'?'),('reports','reports?'),('settings','settings')]:
    off=len(evidence);call('Page.navigate',{'url':origin+'/'+path})
    for _ in range(140):
     js('document.readyState')
     if any(e['path'].startswith(expected) and e.get('status')==200 and e['method']=='GET' for e in evidence[off:]):break
     time.sleep(.1)
    else:raise RuntimeError('Missing successful browser request '+path)
    assert ('Bravo' if label=='Alpha' else 'Alpha')+' Company' not in (js('document.body.innerText') or '')
   until("!!document.querySelector('input[placeholder*=calendly]')")
   for suffix in ['changed','book']:
    value='https://example.test/'+suffix
    js("(()=>{const el=document.querySelector('input[placeholder*=calendly]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,"+json.dumps(value)+");el.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.account-settings-page .button-primary').click()})()")
    for _ in range(80):
     if req('settings',token=t)['bookingUrl']==value:break
     time.sleep(.1)
    else:raise RuntimeError('Booking edit failed: '+str(js('document.body.innerText.slice(0,450)')))
    until("document.body.innerText.includes('Settings saved.')")
    time.sleep(.2)
   call('Page.reload');until("document.querySelector('input[placeholder*=calendly]')?.value==='https://example.test/book'")
   js("document.querySelector('.logout-link').click()");until("location.pathname==='/login' && !localStorage.getItem('bluecode_access_token')")
  call('Page.navigate',{'url':origin+'/login'});until("!!document.querySelector('form')")
  js("localStorage.setItem('bluecode_access_token',"+json.dumps(users[0][1])+");location.assign('/prospects')")
  until("document.body.innerText.includes('Alpha Company')")
  js("window.originalFetch=window.fetch;window.fetch=async(...args)=>{const r=await window.originalFetch(...args);if(String(args[0]).includes('/leads?')&&!window.releasePrior){await new Promise(resolve=>window.releasePrior=resolve)}return r};document.querySelector('a[href=\u005c\u0022/leads\u005c\u0022]').click()")
  until("typeof window.releasePrior==='function'")
  js("localStorage.setItem('bluecode_access_token',"+json.dumps(users[1][1])+");window.dispatchEvent(new StorageEvent('storage',{key:'bluecode_access_token'}))")
  js("window.releasePrior()")
  until("document.body.innerText.includes('Bravo Company') && !document.body.innerText.includes('Alpha Company')")
  js("localStorage.setItem('bluecode_access_token','x.eyJleHAiOjF9.x');window.dispatchEvent(new StorageEvent('storage',{key:'bluecode_access_token'}))")
  until("location.pathname==='/login' && !localStorage.getItem('bluecode_access_token')")
  assert not any(e['path'].startswith('workspace') for e in evidence)
  admin_origin=f'http://127.0.0.1:{admin_port}'
  call('Page.navigate',{'url':admin_origin+'/login'})
  until("location.origin==="+json.dumps(admin_origin)+" && !!document.querySelector('input[type=password]')")
  js("(()=>{let set=(el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))};set(document.querySelector('input[type=email]'),'admin@example.test');set(document.querySelector('input[type=password]'),"+json.dumps(admin_pw)+");document.querySelector('form').requestSubmit()})()")
  until("!!document.querySelector('.admin-nav')")
  import runpy
  verify_ui=runpy.run_path(str(root/'admin/tests/e2e/verify_recovered_ui.py'))['verify']
  verify_ui(call,js,until,out)
  token=users[0][1]
  sid=sql('canonical',"select startup_id from users where email='"+users[0][3]+"'")
  assert req('reports?type=monthly',token=token)['usage'] is None
  sql('canonical',"update subscriptions set started_at=current_date-20,ends_at=current_date-5,status='expired' where startup_id='"+sid+"' and plan_code='trial'")
  req('reports',token=token,status=403)
  sql('canonical',"insert into subscriptions(startup_id,plan_code,status,started_at,ends_at) values('"+sid+"','growth','active',current_date-5,current_date+25)")
  sql('canonical',"insert into hunter_allowances values ('"+sid+"',current_date-20,'prospect','test-item'),('"+sid+"',current_date-20,'contact','test-item'),('"+sid+"',current_date-20,'lead','test-item')")
  for key in ['outreach:db03fixture','followup:db03fixture:1','followup:db03fixture:2']:
   sql('canonical',"insert into mail_messages(startup_id,request_key,sender,recipient,subject,submission,created_at) values('"+sid+"','"+key+"','a','b','fixture','SUBMITTED',current_date-10)")
  report=req('reports',token=token)
  assert report['eligibility']['pilotReportReady'] and report['quota']['code']=='trial'
  assert report['usage']==dict(users=1,prospects=1,qualifiedLeads=1,decisionMakers=1,initialEmails=1,firstFollowUps=1,secondFollowUps=1),report['usage']
  assert 'cost' not in json.dumps(report).lower() and 'cost' not in json.dumps(req('usage',token=token)).lower()
  assert req('reports',token=users[1][1])['usage'] is None
  print('Eligible pilot allowances, locked monthly report and Founder cost exclusion passed',flush=True)
  call('Page.navigate',{'url':origin+'/login'})
  until("location.origin==="+json.dumps(origin)+" && !!document.querySelector('form')")
  js("localStorage.setItem('bluecode_access_token',"+json.dumps(token)+");location.assign('/reports')")
  until("document.querySelector('.report-usage-grid')?.innerText.includes('1 / ')")
  cells=js("Array.from(document.querySelectorAll('.report-usage-grid strong')).map(e=>e.textContent)")
  assert cells==[report['quota']['name']]+[f"{report['usage'][k]} / {report['quota'][k]}" for k in ('users','prospects','qualifiedLeads','decisionMakers','initialEmails','firstFollowUps','secondFollowUps')],cells
  js("document.querySelector('.report-usage-section').scrollIntoView({block:'center'})")
  (out/'founder-db03-section07.png').write_bytes(base64.b64decode(call('Page.captureScreenshot',{'format':'png'})['data']))
  print('Recovered Admin pages, controls and session transitions passed',flush=True)
  print('Browser logout/login, targeted page requests and isolation passed',flush=True)
 finally:
  (out/'browser-network.json').write_text(json.dumps(evidence,indent=2))
  ws.send(json.dumps({'id':seq+1,'method':'Browser.close'}))

def verify_phase2_upgrade():
 # Opt-in rehearsal uses the committed RC2 schema plus its retention ACL correction.
 db='upgraded'
 sql('postgres','create database upgraded')
 baseline='fd5bebb:backend/supabase/'
 sql(db,local(run(['git','show',baseline+'01_schema.sql'])))
 sql(db,run(['git','show',baseline+'02_seed.sql']))
 upgrades=root/'backend/sql-upgrades'
 sql(db,(upgrades/'20261210_retention_permissions.sql').read_text())
 old_plans=sql(db,'select row_to_json(p) from plans p order by code')
 integrity=(upgrades/'20261210_phase2.sql').read_text()
 testing=(upgrades/'20261210_testing_plan.sql').read_text()
 sql(db,"""insert into startups(company_name) values ('Upgrade A'),('Upgrade B');
 insert into users(startup_id,name,email,password_hash)
 select id,company_name,company_name||'@example.test','fixture' from startups;
 insert into prospects(startup_id,company) select id,company_name from startups;
 insert into campaign_templates(startup_id,founder_id,cycle,subject,body)
 select startup_id,id,now(),'fixture','fixture' from users where name='Upgrade A';
 insert into campaign_deliveries(template_id,prospect_id)
 select t.id,p.id from campaign_templates t cross join prospects p;""")
 sql(db,(root/'docs/database/DB_UPGRADE_PREFLIGHT.sql').read_text())
 try:sql(db,integrity)
 except RuntimeError as error:assert 'parents disagree' in str(error)
 else:raise AssertionError('Inconsistent baseline passed')
 assert sql(db,"select count(*) from campaign_deliveries")=='2'
 # Correct only the intentionally inconsistent synthetic test setup, then test success.
 sql(db,"delete from campaign_deliveries where prospect_id in(select id from prospects where company='Upgrade B')")
 sql(db,integrity)
 assert sql(db,'select count(*) from campaign_deliveries d join campaign_templates t on d.template_id=t.id and d.startup_id=t.startup_id')=='1'
 sql(db,testing)
 sql(db,testing)
 assert old_plans==sql(db,"select row_to_json(p) from plans p where code<>'testing' order by code")
 sql(db,"update plans set price_inr=1 where code='testing'")
 try:sql(db,testing)
 except RuntimeError as error:assert 'Testing Plan conflicts' in str(error)
 else:raise AssertionError('Conflicting catalog accepted')
 assert sql(db,"select price_inr from plans where code='testing'")=='1'
 sql(db,"update plans set price_inr=0 where code='testing'")
 retirement=(upgrades/'20261211_retire_mock_testing.sql').read_text()
 sql(db,"insert into subscriptions(startup_id,plan_code) select id,'testing' from startups where company_name='Upgrade A'")
 try:sql(db,retirement)
 except RuntimeError as error:assert 'Referenced Testing Plan' in str(error)
 else:raise AssertionError('Referenced testing assignment removed')
 assert sql(db,"select count(*) from subscriptions where plan_code='testing'")=='1'
 # End the deliberate synthetic conflict to rehearse the eligible upgrade path.
 sql(db,"update subscriptions set plan_code='trial' where plan_code='testing'")
 sql(db,"insert into usage_events(startup_id,kind,units) select id,'ai_evaluation',4 from startups where company_name='Upgrade A'")
 for name in ['20261211_retire_mock_testing.sql','20261211_admin.sql','20261211_db03_usage.sql','20261211_ai_engine.sql','20261212_app01_registration.sql','20261212_app02_onboarding.sql']:
  sql(db,(upgrades/name).read_text())
 assert sql(db,"select count(*) from usage_accounting where kind='ai_evaluation' and units=4 and cost_inr is null and outcome='confirmed'")=='1'
 for fixture in sorted((root/'backend/tests').glob('founder-*.sql')):
  sql(db,fixture.read_text(encoding='utf8'))
 def dump(name):
  lines=run(['pg_dump',*conn,'--schema-only','--schema=public','-d',name]).splitlines()
  return [line for line in lines if not line.startswith((chr(92)+'restrict ',chr(92)+'unrestrict '))]
 assert dump(db)==dump('canonical'),'Fresh and upgraded schema or grants differ'
 assert sql(db,"select to_regclass('public.admin_mock_datasets') is null")=='t'
 (out/'upgrade.txt').write_text('Passed populated baseline migration, mismatch rollback, delivery tenant derivation, preflight execution, repeated Testing seed, conflict rollback, four existing plans unchanged, SQL fixtures on both install paths and public schema/ACL parity. Referenced Testing Plan retirement rejected; eligible retirement and Admin upgrade passed. pg_cron excluded.',encoding='utf8')

try:
 sql('postgres','create role anon; create role authenticated; create role service_role bypassrls; create database unused;' .replace(' create database unused;',''))
 db='canonical'
 sql('postgres','create database canonical')
 app01=os.environ.get('APP01_REGISTRATION_CHECK')
 schema=(sup/'01_schema.sql').read_text(encoding='utf8')
 if app01 in ('upgrade','pre-migration') or os.environ.get('APP02_CHECK')=='upgrade':
  schema=run(['git','show','a71085d:backend/supabase/01_schema.sql'])
 sql(db,local(schema))
 sql(db,(sup/'02_seed.sql').read_text(encoding='utf8'))
 if os.environ.get('APP02_CHECK')=='upgrade':
  from validate_registration import apply_app01_to_populated_database
  apply_app01_to_populated_database(lambda stmt:sql(db,stmt))
  sql(db,(root/'backend/sql-upgrades/20261212_app02_onboarding.sql').read_text())
 if os.environ.get('APP02_CHECK'):
  exercise()
  raise SystemExit(0)
 if app01:
  if app01=='upgrade':
   from validate_registration import apply_app01_to_populated_database
   apply_app01_to_populated_database(lambda statement:sql(db,statement))
  if app01 in ('upgrade','pre-migration'): sql(db,(root/'backend/sql-upgrades/20261212_app02_onboarding.sql').read_text())
  exercise()
  raise SystemExit(0)
 for role in ['anon','authenticated']:
  try:sql(db,'set role '+role+';select id from founder_prospect_cards limit 1')
  except RuntimeError as e:assert 'permission denied' in str(e)
  else:raise RuntimeError('Unexpected projection privileges')
 for p in sorted((root/'backend/tests').glob('founder-*.sql')):
  sql(db,p.read_text(encoding='utf8'))
  print(db,p.name,'passed',flush=True)
 assert sql(db,'select bluecode_schema_version()')=='13'
 assert sql(db,"select count(*) from plans where code in ('trial','starter','growth','pro')")=='4'
 print('Fresh schema readiness 13, four required plans',flush=True)
 if os.environ.get('RUN_PHASE2_UPGRADE')=='1': verify_phase2_upgrade()
 def records(q):
  return json.loads(sql('canonical','select coalesce(json_agg(x),\'[]\') from ('+q+') x'))
 tables=records("select c.relname as name,c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' order by 1")
 for t in tables:
  n=t['name']
  t['columns']=records("select a.attname as name, format_type(a.atttypid,a.atttypmod) as type, a.attnotnull as required from pg_attribute a where attrelid='public."+n+"'::regclass and attnum>0 and not attisdropped order by attnum")
  t['constraints']=records("select conname as name,contype as kind,pg_get_constraintdef(oid) as definition from pg_constraint where conrelid='public."+n+"'::regclass order by conname")
  t['indexes']=records("select indexname as name,indexdef as definition from pg_indexes where schemaname='public' and tablename='"+n+"' order by indexname")
  t['policies']=records("select policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename='"+n+"'")
 (out/'database-catalog.json').write_text(json.dumps(tables,indent=2),encoding='utf8')
 withplan=sql('canonical',"""begin;
 insert into startups(id) values('00000000-0000-4000-8000-000000000001');
 insert into prospects(startup_id,company,icp_fit_score) select '00000000-0000-4000-8000-000000000001','Company '||i,i%101 from generate_series(1,2000) i;
 analyze prospects;
 explain(analyze,buffers) select id,company,score from founder_prospect_cards where startup_id='00000000-0000-4000-8000-000000000001' and priority='High' order by score desc,id limit 25;
 explain(analyze,buffers) select founder_counts('00000000-0000-4000-8000-000000000001'); rollback;""")
 (out/'founder-query-plans.txt').write_text(withplan,encoding='utf8')
 print('catalog tables',len(tables),flush=True)
 exercise()
finally:
 run(['pg_ctl','-D',str(cluster),'-m','fast','-w','stop'])
