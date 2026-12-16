'use client';
import {useEffect,useRef,useState} from 'react';
import {api} from '../../../../shared/api/client.js';
import {liveApiEnabled} from '../../../../config/passive.js';
export default function Callback(){
 const started=useRef(false);
 const [message,setMessage]=useState('Checking Gmail authorization…');
 useEffect(()=>{
  if(!liveApiEnabled||started.current)return;
  started.current=true;
  const params=new URLSearchParams(location.search);
  history.replaceState(null,'',location.pathname);
  const key='bluecode.gmail.oauth.state',state=sessionStorage.getItem(key);
  if(!state||params.get('state')!==state){setMessage('Start Gmail connection again in Outreach.');return;}
  sessionStorage.removeItem(key);
  const code=params.get('code');
  const query=new URLSearchParams(code&&!params.has('error')?{state,code}:{state,error:'access_denied'});
  api('/mail/auth/callback?'+query).then(r=>{
   if(!r?.connected)throw Error();
   location.replace('/outreach');
  }).catch(()=>setMessage('Connection unconfirmed. Check Gmail in Outreach.'));
 },[]);
 return <main role="status">{liveApiEnabled?message:'Gmail connection unavailable.'}</main>;
}
