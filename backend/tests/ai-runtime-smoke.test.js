import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const smoke=fileURLToPath(new URL('../scripts/ai-runtime-smoke.js',import.meta.url));
async function expectFailure(base,expected) {
  await assert.rejects(promisify(execFile)(process.execPath,[smoke],{
    env:{SystemRoot:process.env.SystemRoot,NODE_ENV:'test',OLLAMA_BASE_URL:base,AI_OBSERVABILITY:'disabled'},
    timeout:10000,windowsHide:true
  }), e=>e.code===1 && e.stdout==='' && e.stderr.trim()==='AI smoke failed: '+expected);
}

test('smoke diagnostics identify a refused listener without fallback',async()=>{
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  server.close();
  await once(server,'close');
  await expectFailure('http://127.0.0.1:'+port,
    'OLLAMA_CONNECTION_REFUSED (check OLLAMA_BASE_URL against the local Ollama listener)');
});

test('smoke reports HTTP status only and never repeats inference',async t=>{
  let requests=0;
  const server=createServer((req,res)=>{
    requests++;
    res.writeHead(404).end('sensitive provider details');
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  await expectFailure('http://127.0.0.1:'+server.address().port,'OLLAMA_HTTP_404');
  assert.equal(requests,1);
});

test('smoke does not print secrets from invalid provider configuration',async()=>{
  await expectFailure('http://secret:private@127.0.0.1:11434','AI_CONFIGURATION_ERROR');
});
