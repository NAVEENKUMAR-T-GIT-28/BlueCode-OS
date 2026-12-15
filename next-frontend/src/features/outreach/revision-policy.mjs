const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function revisionPayload(action,id,input={}){
 if(!uuid(id)||!['edit','approve','revoke'].includes(action))throw Error('Revision action not authorized');
 if(action!=='edit')return {action,revisionId:id};
 const {subject,body}=input;
 if(typeof subject!=='string'||typeof body!=='string'||!subject.trim()||!body.trim()||subject.length>200||body.length>10000||/[\x00-\x1f\x7f-\x9f\u2028\u2029]/u.test(subject)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(body))throw Error('Invalid draft content');
 return {action,revisionId:id,subject:subject.trim(),body:body.trim()};
}
export function authorizeRevisionBody(raw){
 const p=JSON.parse(raw);const expected=revisionPayload(p.action,p.revisionId,p);
 if(Object.keys(p).length!==Object.keys(expected).length||Object.keys(expected).some(k=>p[k]!==expected[k]))throw Error('Revision body not authorized');
}
export function confirmRevision(result,recordId,p){
 if(!uuid(recordId)||result?.id!==recordId||!uuid(result.revisionId)||result.status!==(p.action==='approve'?'approved':'draft')||(p.action==='approve'?result.revisionId!==p.revisionId:result.revisionId===p.revisionId))throw Error('Revision action unconfirmed. Reload before retrying.');
 return result;
}
