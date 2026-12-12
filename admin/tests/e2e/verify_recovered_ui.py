"""Exercise the production UI in the disposable PostgREST/Chrome harness."""
import base64
import json
import time

def verify(call, js, until, out):
    def viewport(width,height):
        call('Emulation.setDeviceMetricsOverride',dict(width=width,height=height,deviceScaleFactor=1,mobile=width<600))
    def capture(name):
        time.sleep(.4)
        (out/(name+'.png')).write_bytes(base64.b64decode(call('Page.captureScreenshot',{'format':'png'})['data']))
    def click(text):
        expr="Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==="+json.dumps(text)+" && !b.disabled)"
        until("!!("+expr+")")
        js("("+expr+").click()")
    def settled():
        until("!document.querySelector('[role=status],[role=alert]') && !!document.querySelector('.admin-panel')")
    def input(selector,value):
        js("(()=>{const e=document.querySelector("+json.dumps(selector)+");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,"+json.dumps(value)+");e.dispatchEvent(new Event('input',{bubbles:true}))})()")
    def checktext(value):
        until("document.body.innerText.includes("+json.dumps(value)+")")
    viewport(1440,900)
    until("document.querySelectorAll('.admin-metric').length===5")
    capture('dashboard')
    assert js("getComputedStyle(document.querySelector('.admin-nav-item')).display") in ('flex','inline-flex')
    viewport(390,844)
    capture('mobile')
    js("document.querySelector('[aria-label=\"Open navigation\"]').click()")
    until("!!document.querySelector('.admin-sidebar-open')")
    capture('mobile-navigation')
    js("document.querySelector('.admin-mobile-close').click()")
    viewport(1440,900)
    for name,title in [('users','User management'),('startups','Startup management'),('workspace','Workspace management'),('document-acceptance','Document acceptance'),('activity','User activity'),('ai-usage','AI usage'),('prospects','Prospect management'),('email','Email activity'),('subscriptions','Subscriptions'),('apis','API management'),('analytics','Reports & analytics'),('support','Support & audit logs')]:
        js("window.entryStart=performance.now()")
        js("Array.from(document.querySelectorAll('.admin-nav-item')).find(b=>b.textContent.trim()==="+json.dumps(title)+").click()")
        until("location.pathname==="+json.dumps('/'+name))
        settled()
        capture(name)
        if name in ('users','startups','workspace','subscriptions'):
            dataset='workspaces' if name=='workspace' else name
            paths=js("performance.getEntriesByType('resource').filter(r=>r.startTime>=window.entryStart).map(r=>new URL(r.name).pathname).filter(p=>p.startsWith('/api/admin/'))")
            expected=[dataset,dataset+'/summary']+(['plans'] if name=='users' else [])
            assert sorted(paths)==sorted('/api/admin/'+p for p in expected),(name,paths)
        if name=='users':
            js("const filter=document.querySelector('[aria-label=\"Filter by plan\"]');filter.value='pro';filter.dispatchEvent(new Event('change',{bubbles:true}))")
            checktext('No results found.')
            js("filter.value='';filter.dispatchEvent(new Event('change',{bubbles:true}))")
            checktext('View profile')
            input('.admin-search input','no-matching-founder')
            checktext('No results found.')
            input('.admin-search input','')
            click('View profile')
            checktext('INDIVIDUAL USER')
            click('AI & API monitoring')
            settled()
            click('Back to users')
        if name=='startups':
            click('View report')
            checktext('Activity & Engagement Report')
            capture('startups-detail')
            js("window.confirm=()=>true")
            click('Suspend workspace')
            checktext('Activate workspace')
            click('Activate workspace')
            checktext('Suspend workspace')
        if name=='users':
            js("const sel=document.querySelector('[aria-label=\"Filter by status\"]');sel.value='suspended';sel.dispatchEvent(new Event('change',{bubbles:true}))")
            checktext('No results found.')
            js("const sel2=document.querySelector('[aria-label=\"Filter by status\"]');sel2.value='';sel2.dispatchEvent(new Event('change',{bubbles:true}))")
            checktext('View profile')
            click('Export current page')
            until("!!performance.getEntriesByType('resource').find(r=>r.name.includes('/exports/users'))")
        if name=='ai-usage':
            click_next="document.querySelector('[aria-label=\"Next page\"]')"
            until("!("+click_next+").disabled")
            js(click_next+".click()")
            checktext('Page 2 of')
            # Inject a single failed GET to exercise the real page error/retry path.
            js("window.normalFetch=window.fetch;window.fetch=(url,opts)=>{if(String(url).includes('/ai-usage?')){window.fetch=window.normalFetch;return Promise.resolve(new Response('{}',{status:503}))}return window.normalFetch(url,opts)}")
            js("document.querySelector('[aria-label=\"Previous page\"]').click()")
            checktext('Retry')
            click('Retry')
            settled()
            js("document.querySelector('.admin-sort-button').click()")
            settled()
        if name=='email':
            click('Campaigns')
            click('View details')
            checktext('Campaign details')
            settled()
            capture('email-detail')
            click('Back to campaigns')
            click('Follow-ups')
            settled()
        if name=='subscriptions':
            active_before=int(js("document.querySelector('.admin-metric strong').textContent"))
            click('View details')
            checktext('Current plan')
            was_active=js("document.querySelector('.admin-profile-kv').innerText.toLowerCase().includes('active')")
            next_status='trialing' if was_active else 'active'
            js("const e=document.querySelectorAll('.admin-table-tools select')[1];e.value="+json.dumps(next_status)+";e.dispatchEvent(new Event('change',{bubbles:true}))")
            click('Update assignment')
            until("!!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Update assignment'&&b.disabled)")
            click('Back to subscriptions')
            until("document.querySelector('.admin-metric strong')?.textContent==="+json.dumps(str(active_before+(-1 if was_active else 1))))
            click('Plan catalog')
            settled()
        if name=='support':
            click('System status')
            checktext('Database schema version')
            click('My sessions')
            checktext('Revoke session')
    assert not js("document.body.innerText.includes('DEMO MODE')")
    # Delay the network briefly so leaving the directory cancels a real pending GET.
    call('Network.emulateNetworkConditions',dict(offline=False,latency=600,downloadThroughput=-1,uploadThroughput=-1))
    click('User management')
    until("!!document.querySelector('[role=status]')")
    click('Workspace management')
    checktext('Workspace directory')
    settled()
    call('Network.emulateNetworkConditions',dict(offline=False,latency=0,downloadThroughput=-1,uploadThroughput=-1))
    js("document.querySelector('[aria-label=\"Admin profile\"]').click()")
    js("window.disposableSession=sessionStorage.getItem('bluecode_admin_access')")
    click('Sign out')
    until("location.pathname==='/login' && !sessionStorage.getItem('bluecode_admin_access')")
    # Reopen a protected route with the just-revoked disposable session.
    js("sessionStorage.setItem('bluecode_admin_access',window.disposableSession);location.assign('/users')")
    until("location.pathname==='/login' && !sessionStorage.getItem('bluecode_admin_access') && !!document.querySelector('input[type=password]')")
