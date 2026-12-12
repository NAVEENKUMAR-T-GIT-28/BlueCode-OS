import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {legalConsentsSchema} from '../src/modules/auth/currentAgreements.js';
import {openApiSpec} from '../src/docs-openapi.js';

// Load the actual Founder manifest with only its bundler-specific HTML imports stubbed.
const source=await readFile(new URL('../../frontend/src/legalDocuments.js',import.meta.url),'utf8');
const manifest=await import('data:text/javascript;base64,'+Buffer.from(
  source.replace(/^import (\w+) from "[^"]+\?raw";/gm,"const $1='';")).toString('base64'));
const accepted=manifest.LEGAL_DOCUMENTS.map(({id:documentId,title:documentTitle,version,sha256})=>({
  documentId,documentTitle,version,sha256,openedAt:new Date().toISOString(),readAt:new Date().toISOString(),accepted:true,acceptedAt:new Date().toISOString()
}));
test('registration and OpenAPI agree with each Founder policy file',()=>{
  assert.deepEqual(legalConsentsSchema.parse(accepted),accepted);
  const docs=openApiSpec.paths['/api/auth/register'].post.requestBody.content['application/json'].schema.properties.legalConsents.items.oneOf;
  assert.deepEqual(docs.map(({properties:p})=>[p.documentId.enum[0],p.documentTitle.enum[0],p.version.enum[0]]),
    accepted.map(d=>[d.documentId,d.documentTitle,d.version]));
});
for(const [name,items] of [
  ['missing timestamps',accepted.map(item=>({...item,openedAt:null,readAt:null}))],
  ['missing',accepted.slice(1)],['duplicate',[...accepted.slice(1),accepted[1]]],
  ...Object.entries({unaccepted:{accepted:false},unsupported:{documentId:'ai'},version:{version:'demo-2026-11-06'},
    swapped:{version:accepted[1].version},title:{documentTitle:accepted[1].documentTitle},hash:{sha256:'incorrect'}})
    .map(([name,change])=>[name,[{...accepted[0],...change},...accepted.slice(1)]])
])test('rejects '+name+' agreement',()=>assert.equal(legalConsentsSchema.safeParse(items).success,false));
