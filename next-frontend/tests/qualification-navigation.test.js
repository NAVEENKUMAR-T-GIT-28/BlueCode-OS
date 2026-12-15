import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualificationHref,resultPath} from '../src/features/discovery/discoveryProfiles.mjs';
test('qualification links use an exported route and preserve scope',()=>{
 const href=qualificationHref('p/1','i&2');
 const url=new URL(href,'http://localhost');
 assert.equal(url.pathname,'/prospects');
 assert.equal(url.searchParams.get('prospectId'),'p/1');
 assert.equal(url.searchParams.get('icpId'),'i&2');
 assert.equal(qualificationHref(null,'i'),null);
 assert.equal(resultPath({view:'history',id:'p/1',icpId:'i&2'}),'/prospects/p%2F1/intelligence?q=&page=1&limit=25&icpId=i%262');
});
test('history uses the existing suspense route and does not expose search or primary mutation',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const source=read('src/features/discovery/Discovery.jsx');
 assert.match(source,/resolvedView=view==='prospects'&&id\?'history':view/);
 assert.match(source,/disabled=\{history\|\|busy/);
 assert.match(source,/editable=\{!history\}/);
 assert.doesNotMatch(source,/href=\{`\/prospects\/\$/);
 assert.match(read('src/app/(founder)/prospects/page.js'),/Suspense/);
});
