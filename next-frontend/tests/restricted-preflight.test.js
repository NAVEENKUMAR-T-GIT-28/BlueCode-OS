import test from 'node:test';
import assert from 'node:assert/strict';
import {preflight,validateDocker,validateImages,checkPort} from '../scripts/restricted-preflight.mjs';
import {createServer} from 'node:net';
const endpoint='npipe:////./pipe/dockerDesktopLinuxEngine';
const id='sha256:'+'a'.repeat(64);
test('preflight only inspects local engine and images and probes fixed ports',async()=>{
 const calls=[],ports=[];const result=await preflight({docker:args=>{calls.push(args);return args.includes('info')?'linux':args[0]==='context'?endpoint:id;},probe:async p=>ports.push(p)});
 assert.deepEqual(ports,[4000,5172,54042]);assert.equal(result.activation,false);assert.equal(calls.length,4);assert.ok(calls.every(a=>a.includes('inspect')||a.includes('info')));
});
test('remote engines and missing images fail closed',()=>{
 assert.throws(()=>validateDocker('linux','tcp://remote:2375'));assert.throws(()=>validateDocker('windows',endpoint));assert.throws(()=>validateImages({}));
});
test('occupied port is rejected without stopping its owner',async()=>{
 const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));try{await assert.rejects(checkPort(s.address().port),{code:'EADDRINUSE'});assert.equal(s.listening,true);}finally{await new Promise(r=>s.close(r));}
});
