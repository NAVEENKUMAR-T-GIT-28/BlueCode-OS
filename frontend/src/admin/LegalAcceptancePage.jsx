import {useEffect,useState} from 'react';
import {adminApi} from '../api.js';
export function LegalAcceptancePage(){
 const [offset,setOffset]=useState(0),[result,setResult]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;setResult(null);setError('');adminApi(`/document-acceptance-logs?limit=25&offset=${offset}`).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[offset]);
 const fields=['user_id','founder_full_name','founder_email','startup_id','document_id','document_title','document_version','document_sha256','accepted','acceptance_method','user_agent','accepted_at'];
 return <section><h2>Legal acceptance records</h2><p>Read-only records. Session identifiers and IP addresses are withheld for privacy.</p>{error?<p role="alert">{error}</p>:!result?<p>Loading records…</p>:<><p>{result.total??'Unknown'} records</p><div style={{overflowX:'auto'}}><table><thead><tr>{fields.map(f=><th key={f}>{f.replaceAll('_',' ')}</th>)}</tr></thead><tbody>{result.data.map(r=><tr key={r.id}>{fields.map(f=><td key={f}>{r[f]==null?'Not recorded':String(r[f])}</td>)}</tr>)}</tbody></table></div><button disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-25))}>Previous</button> <button disabled={result.data.length<25||offset+25>=result.total} onClick={()=>setOffset(offset+25)}>Next</button></>}</section>;
}
