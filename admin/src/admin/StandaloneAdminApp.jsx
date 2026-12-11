import {useEffect,useState} from 'react';
import {AdminLoginPage} from './AdminLoginPage.jsx';
import {AdminApp} from './AdminApp.jsx';
import {api,session} from '../services/api.js';

export function StandaloneAdminApp(){
 const [user,setUser]=useState(null),[checking,setChecking]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  const ended=()=>{session.clear();setUser(null);setError('');history.replaceState({},'','/login');};
  window.addEventListener('admin-session-ended',ended);
  async function check(){
   setChecking(true);setError('');
   try{if(session.get()){const result=await api.auth.me({},controller.signal);if(!controller.signal.aborted){if(location.pathname==='/login')history.replaceState({},'','/');setUser(result.user);}}}
   catch(e){if(!controller.signal.aborted&&session.get())setError(e.message);}
   finally{if(!controller.signal.aborted)setChecking(false);}
  }
  check();return()=>{controller.abort();window.removeEventListener('admin-session-ended',ended);};
 },[retry]);
 async function signIn(credentials){
  try{const result=await api.login(credentials);session.set(result.token);
   const me=await api.auth.me();history.replaceState({},'','/');setUser(me.user);return {ok:true};}
  catch(e){session.clear();return {ok:false,message:e.message};}
 }
 async function logout(){
  try{await api.logout();session.clear();setUser(null);history.replaceState({},'','/login');}
  catch(e){setError(e.message);}
 }
 if(checking)return <p role="status">Checking administrator session…</p>;
 if(error)return <p role="alert">{error} <button onClick={()=>setRetry(v=>v+1)}>Retry</button></p>;
 return user?<AdminApp user={user} onLogout={logout}/>:<AdminLoginPage onSignIn={signIn}/>;
}
