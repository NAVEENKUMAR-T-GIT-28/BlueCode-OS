import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationPayload,registerFounder} from '../src/features/auth/registration.js';
import {LEGAL_DOCUMENTS} from '../src/legalDocuments.js';
import {createAuthLifecycle} from '../src/features/auth/session-lifecycle.js';
const t='2026-01-01T00:00:00.000Z';
const input={name:' Founder ',email:' A@B.COM ',password:'password',openedAt:{},readDocs:{},consents:{}};
for(const d of LEGAL_DOCUMENTS){input.openedAt[d.id]=t;input.readDocs[d.id]=t;input.consents[d.id]={acceptedAt:t};}
test('registration preserves exact legal metadata and validates timestamps',()=>{const p=registrationPayload(input);assert.equal(p.email,'a@b.com');assert.equal(p.legalConsents.length,4);assert.deepEqual(p.legalConsents.map(x=>x.sha256),LEGAL_DOCUMENTS.map(x=>x.sha256));assert.throws(()=>registrationPayload({...input,readDocs:{}}));assert.throws(()=>registrationPayload({...input,password:'😀'.repeat(19)}));});
test('fixture registration restores authoritative onboarding',async()=>{const calls=[];const user={id:'u',startupId:'s',role:'owner'};const c=createAuthLifecycle({mode:'fixture',fixtureFetch:(url,opts)=>{calls.push(url.pathname);return new Response(JSON.stringify(url.pathname.endsWith('register')?{user}:{user,navigation:{onboardingComplete:false}}),{status:200});}});assert.equal(await registerFounder(c.register,input),'/onboarding');assert.deepEqual(calls,['/api/auth/register','/api/auth/me']);c.dispose();});
test('passive registration rejects without session',async()=>{const c=createAuthLifecycle();await assert.rejects(registerFounder(c.register,input));assert.equal(c.snapshot().data,undefined);c.dispose();});
