import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {routes,validateConfig,verifyExport} from '../scripts/verify-release.mjs';
test('release rejects enabled API, wrong ports and proxy configuration',()=>{
 const args=[{output:'export'},false,'http://127.0.0.1:4000/api',5172,5173];
 assert.doesNotThrow(()=>validateConfig(...args));
 for(const [i,v] of [[0,{output:'export',rewrites(){}}],[1,true],[2,'http://127.0.0.1:4199/api'],[3,5173],[4,5172]]){const bad=[...args];bad[i]=v;assert.throws(()=>validateConfig(...bad));}
});
test('release requires HTML for every expected route',()=>{
 const root=mkdtempSync(join(tmpdir(),'bluecode-export-'));
 try{assert.throws(()=>verifyExport(root),/Missing HTML/);for(const route of routes){const path=join(root,route==='/'?'index.html':route.slice(1)+'.html');mkdirSync(dirname(path),{recursive:true});writeFileSync(path,'<!DOCTYPE html><html></html>');}assert.doesNotThrow(()=>verifyExport(root));rmSync(join(root,'prospects.html'));assert.throws(()=>verifyExport(root),/prospects/);}finally{rmSync(root,{recursive:true,force:true});}
});
