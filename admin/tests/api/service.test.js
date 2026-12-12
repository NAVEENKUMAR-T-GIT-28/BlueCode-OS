import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {api,downloadPage,session} from '../../src/services/api.js';

const json = (body,status=200) => new Response(JSON.stringify(body),{status});
const catalog = () => json({data:[{code:'trial',name:'Trial'}],pagination:{total:1}});
beforeEach(()=>{
 const values=new Map();
 vi.stubGlobal('sessionStorage',{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)});
 vi.stubGlobal('window',new EventTarget());
 vi.stubGlobal('fetch',vi.fn());
 session.set('synthetic-session');
});
afterEach(()=>{session.clear();vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('authenticated Admin HTTP contracts',()=>{
 it.each([
  ['auth/me',api.auth.me],['auth/sessions',api.auth.sessions],['dashboard',api.dashboard.summary],
  ['dashboard/trends',api.dashboard.trends],['dashboard/feature-usage',api.dashboard.features],
  ['users',api.users.list],['users/summary',api.users.summary],['startups',api.startups.list],
  ['startups/summary',api.startups.summary],['workspaces',api.workspaces.list],['workspaces/summary',api.workspaces.summary],
  ['subscriptions',api.subscriptions.list],['subscriptions/summary',api.subscriptions.summary],['plans',api.subscriptions.plans],
  ['activity',api.activity.list],['ai-usage',api.usage.list],['prospect-activity',api.prospects.list],
  ['email-activity',api.email.list],['email-campaigns',api.email.campaigns],['followups',api.email.followups],
  ['providers',api.providers.summary],['reports/cards',api.reports.cards],['audit-events',api.audit.list]
 ])('GET %s passes the session, signal and response',async(path,load)=>{
  fetch.mockResolvedValue(json({data:{observed:0}}));
  const signal=new AbortController().signal;
  expect(await load({},signal)).toEqual({data:{observed:0}});
  expect(fetch).toHaveBeenCalledWith('/api/admin/'+path,expect.objectContaining({method:'GET',signal,headers:{Authorization:'Bearer synthetic-session'}}));
 });
 it('serializes search and omits blank filters',async()=>{
  fetch.mockResolvedValue(json({data:[]}));
  await api.users.list({search:'A & B',status:'',page:2});
  expect(fetch.mock.calls[0][0]).toBe('/api/admin/users?search=A+%26+B&page=2');
 });
 it.each([
  ['auth/login','POST',()=>api.login({email:'operator@example.test'}),{email:'operator@example.test'}],
  ['auth/logout','POST',api.logout],['auth/sessions/a%2Fb','DELETE',()=>api.revoke('a/b')],
  ['subscriptions/id','PATCH',()=>api.updateSubscription('id',{planCode:'trial'}),{planCode:'trial'}],
  ['startups/id/status','PATCH',()=>api.status('id','active'),{status:'active'}]
 ])('%s uses %s',async(path,method,action,body)=>{
  fetch.mockResolvedValue(new Response(null,{status:204}));
  expect(await action()).toBeNull();
  expect(fetch.mock.calls[0][0]).toBe('/api/admin/'+path);
  expect(fetch.mock.calls[0][1].method).toBe(method);
  expect(fetch.mock.calls[0][1].body).toBe(JSON.stringify(body));
 });
 it('exports only the authorized response using the chosen columns',async()=>{
  const link={click:vi.fn()};
  vi.stubGlobal('document',{createElement:()=>link});
  const objectURL=vi.spyOn(URL,'createObjectURL');
  fetch.mockResolvedValue(json({data:[{name:'=sample',hidden:'unused'}]}));
  await downloadPage('users',{page:2},[{key:'name',label:'User'}]);
  expect(fetch.mock.calls[0][0]).toBe('/api/admin/exports/users?page=2');
  expect(await objectURL.mock.calls[0][0].text()).toBe('"User"\r\n"\'=sample"');
  expect(link.click).toHaveBeenCalledOnce();
 });
});

describe('session plan catalog',()=>{
 it('shares in-flight work, survives one reader cancelling and expires after one minute',async()=>{
  vi.useFakeTimers();
  let finish;
  fetch.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockImplementation(async()=>catalog());
  const controller=new AbortController();
  const first=api.subscriptions.catalog(controller.signal);
  const second=api.subscriptions.catalog();
  controller.abort();
  await expect(first).rejects.toMatchObject({name:'AbortError'});
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);
  finish(catalog());
  await second;
  await api.subscriptions.catalog();
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(60_001);
  await api.subscriptions.catalog();
  expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('aborts an abandoned load and permits retry after cancellation or failure',async()=>{
  fetch.mockImplementationOnce((url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason))))
   .mockResolvedValueOnce(json({error:'try later'},503)).mockResolvedValueOnce(catalog());
  const reader=new AbortController(), pending=api.subscriptions.catalog(reader.signal);
  reader.abort();
  await expect(pending).rejects.toMatchObject({name:'AbortError'});
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  await expect(api.subscriptions.catalog()).rejects.toThrow('try later');
  expect((await api.subscriptions.catalog()).data[0].code).toBe('trial');
 });
 it('invalidates on logout, identity change and unauthorized response',async()=>{
  fetch.mockImplementation(async()=>catalog());
  await api.subscriptions.catalog();
  session.clear();session.set('synthetic-session');
  await api.subscriptions.catalog();
  session.set('second-session');
  await api.subscriptions.catalog();
  fetch.mockResolvedValueOnce(json({error:'expired'},401));
  await expect(api.auth.me()).rejects.toThrow('expired');
  expect(session.get()).toBeFalsy();
  session.set('second-session');
  await api.subscriptions.catalog();
  expect(fetch).toHaveBeenCalledTimes(5);
 });
});
