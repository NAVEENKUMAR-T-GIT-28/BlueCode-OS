import {pageFixture} from './pages.mjs';
import {authorizeSettings} from '../src/features/settings/mutation-policy.mjs';
import {fixtureLifecycle} from './lifecycle.mjs';
import {engagement} from './engagement.mjs';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export function createFixtureServer({workspace='empty'}={}){
 if(!['empty','onboarding','populated'].includes(workspace))throw Error('Unknown synthetic workspace');
 const navigation={onboardingComplete:workspace!=='onboarding'};
 const sessions=new Set();
 const user={id:randomUUID(),startupId:randomUUID(),role:'owner',name:'Synthetic Founder',email:'founder@example.invalid'};
 const settings=pageFixture('/api/settings',user);
 Object.assign(settings.startup,{product:'Synthetic product',problemSolved:'Synthetic problem'});
 const lifecycle=fixtureLifecycle(user,settings,navigation,workspace==='populated');
 const engage=engagement(user,lifecycle.initialProfile);
 return http.createServer(async(req,res)=>{
 const send=(status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));};
 const origin=req.headers.origin;
 if(req.headers.host!=='127.0.0.1:4199'||(origin&&origin!=='http://127.0.0.1:5172'))return send(403,{error:'Fixture origin rejected'});
 if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin');}
 if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, PATCH, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, X-CSRF-Token, X-Request-ID');return send(204,null);}
 const path=req.url, method=req.method;
 if(method==='GET'&&path==='/api/health')return send(200,{fixture:true});
 if(req.headers['x-csrf-token']!=='bluecode-browser')return send(403,{error:'CSRF required'});
 const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('bluecode_fixture='))?.slice(17);
 if(method==='POST'&&path==='/api/auth/login'){
 let raw='';try{for await(const chunk of req){raw+=chunk;if(raw.length>8192)return send(413,{error:'Too large'});}const b=JSON.parse(raw);if(b.email!==user.email||b.password!=='fixture-only-password')return send(401,{error:'Synthetic credentials required'});}catch{return send(400,{error:'Invalid JSON'});}
 sessions.delete(token);const id=randomUUID();sessions.add(id);return send(200,{user},{'Set-Cookie':`bluecode_fixture=${id}; HttpOnly; SameSite=Strict; Path=/api`});}
 if(method==='POST'&&path==='/api/auth/logout'){sessions.delete(token);return send(200,{loggedOut:true},{'Set-Cookie':'bluecode_fixture=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/api'});}
 if(!sessions.has(token))return send(401,{error:'Fixture session required'});
 if(method==='GET'&&path==='/api/auth/me?view=founder')return send(200,{user,navigation});
 if(method==='POST'&&path==='/api/auth/refresh')return send(200,{success:true});
 if(method==='GET'&&path==='/api/dashboard?view=actions'){
  const {counts}= (engage('GET','/api/dashboard?view=founder')?.[1]??pageFixture('/api/dashboard?view=founder',user));
  const {summary}= (engage('GET','/api/pipeline')?.[1]??pageFixture('/api/pipeline',user));
  return send(200,{counts,stages:summary.stages,active:lifecycle('GET','/api/subscriptions/current')[1].active});
 }
 if(method==='GET'){const result=engage(method,path)??lifecycle(method,path);if(result)return send(...result);}
 if(['POST','PUT'].includes(method)||(method==='PATCH'&&path!=='/api/settings')){let raw='';try{for await(const chunk of req){raw+=chunk;if(raw.length>16384)return send(413,{error:'Too large'});}const body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))return send(400,{error:'Invalid body'});if(!sessions.has(token))return send(401,{error:'Fixture session required'});const result=engage(method,path,body)??lifecycle(method,path,body);if(result)return send(...result);}catch{return send(400,{error:'Invalid JSON'});}}
 if(method==='PATCH'&&path==='/api/settings'){
 let raw='';try{for await(const chunk of req){raw+=chunk;if(raw.length>16384)return send(413,{error:'Too large'});}const p=JSON.parse(raw);if(!authorizeSettings(p))return send(400,{error:'Empty update'});if(!sessions.has(token))return send(401,{error:'Fixture session required'});for(const group of ['startup','account','notificationPreferences'])Object.assign(settings[group],p[group]);if(Object.hasOwn(p.startup,'bookingUrl'))settings.bookingUrl=p.startup.bookingUrl;return send(200,{saved:true});}catch{return send(400,{error:'Invalid settings update'});}
 }
 if(method==='GET'){const data=pageFixture(path,user,settings);if(data!==undefined)return send(200,data);}
 return send(501,{error:'Fixture endpoint not implemented'});
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)createFixtureServer().listen(4199,'127.0.0.1',()=>console.log('Synthetic API fixture: 127.0.0.1:4199'));
