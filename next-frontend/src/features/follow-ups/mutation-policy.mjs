import {activeStage} from './read-state.mjs';
export const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function payload(action,stage,revisionId,body){
 if(!['edit','approve','pause','resume','cancel'].includes(action)||![1,2].includes(stage)||!(revisionId===null||uuid(revisionId))||(action==='approve'&&!uuid(revisionId)))throw Error('Follow-up action not authorized');
 const p={action,stage,revisionId};
 if(action==='edit'){if(typeof body!=='string'||body.length>10000||!body.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cs}]/u.test(body))throw Error('Invalid follow-up body');p.body=body.trim();}return p;
}
export function authorize(raw){const p=JSON.parse(raw),expected=payload(p.action,p.stage,p.revisionId,p.body);if(Object.keys(p).length!==Object.keys(expected).length||Object.keys(expected).some(k=>p[k]!==expected[k]))throw Error('Invalid follow-up request');}
export function eligible(row,p){return uuid(row?.id)&&activeStage(row,p.stage)&&row.revision_id===p.revisionId&&!row.send_revision&&(p.action==='resume'?row.status==='paused':p.action==='pause'?row.status!=='paused':p.action==='cancel'?true:row.status==='due'&&(p.action!=='approve'||row.approved===false));}
