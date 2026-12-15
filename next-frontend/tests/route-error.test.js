import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('founder route error boundary offers explicit recovery inside persistent shell',()=>{
 const source=read('src/app/(founder)/error.js');
 assert.match(source,/^'use client'/);
 assert.match(source,/kind="error"/);
 assert.match(source,/onClick=\{\(\)=>reset\(\)\}/);
 assert.match(source,/href="\/dashboard"/);
 assert.match(read('src/app/(founder)/layout.js'),/<FounderShell>\{children\}<\/FounderShell>/);
});
test('route recovery does not expose raw exceptions or dispatch mutations',()=>{
 const source=read('src/app/(founder)/error.js');
 assert.doesNotMatch(source,/error\.message|error\.stack|fetch\(|apiRequest|useEffect|location\.reload/);
 assert.match(source,/Check saved results before submitting again/);
});
