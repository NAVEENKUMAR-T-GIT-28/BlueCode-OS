import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('page responsive safeguards are founder scoped and preserve desktop form columns',()=>{
 const css=read('src/app/(founder)/page-accessibility.css');
 assert.match(read('src/app/(founder)/layout.js'),/import "\.\/page-accessibility\.css"/);
 assert.match(css,/@media\(max-width:600px\)\{\s*#workspace-content \.legacy-public \.form-grid\{grid-template-columns:minmax\(0,1fr\)\}/);
 assert.match(css,/min-height:44px/);
 assert.match(css,/overflow-wrap:anywhere/);
 assert.match(css,/:focus-visible\{outline:2px solid/);
});
test('qualification table scroll region is keyboard reachable and named',()=>{
 assert.match(read('src/features/discovery/Discovery.jsx'),/className="table-scroll discovery-table-scroll" role="region" aria-label="Qualification results table" tabIndex=\{0\}/);
 assert.match(read('src/app/(founder)/page-accessibility.css'),/\.discovery-table-scroll\)\{[^}]*overflow-x:auto/);
});
