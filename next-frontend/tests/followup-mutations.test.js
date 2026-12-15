import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
import {assertEndpoint} from '../src/shared/api/endpoint-policy.js';
const id='12345678-1234-1234-1234-123456789abc',row={id,outreach_id:id,stage:1,status:'due',revision_id:id,approved:false,outreach:{prospects:{}}};
async function fixture(replies=[]){const calls=[];const c=createAuthLifecycle({mode:'fixture',fixtureFetch(url,o){calls.push(o.method);return new Response(JSON.stringify(url.pathname.endsWith('/auth/me')?{user:{id:'u',startupId:'s',role:'owner'},navigation:{onboardingComplete:true}}:o.method==='GET'?{followUp:row,replies}:{action:JSON.parse(o.body).action}));}});await c.restore();return {c,calls,identity:c.snapshot().data};}
test('follow-up fixture verifies fresh sequence and acknowledges explicit edit',async()=>{const {c,calls,identity}=await fixture();await c.followupAction('edit',row,1,'Draft',identity);assert.deepEqual(calls,['GET','GET','PATCH']);c.dispose();});
test('reply suppression and provider actions fail closed',async()=>{const {c,calls,identity}=await fixture([{}]);await assert.rejects(c.followupAction('approve',row,1,null,identity));assert.deepEqual(calls,['GET','GET']);for(const action of ['send','generate'])assert.throws(()=>assertEndpoint('/follow-ups/'+id,'PATCH',JSON.stringify({action,stage:1,revisionId:id})));c.dispose();});
