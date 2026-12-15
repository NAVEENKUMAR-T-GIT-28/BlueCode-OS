import test from 'node:test';
import assert from 'node:assert/strict';
import {provision} from '../scripts/restricted-db.mjs';
function fixture(fail=false){const calls=[];let owner;let count=0;const run=(args,opts)=>{calls.push([args,opts]);if(args.includes('port'))return '127.0.0.1:54042';if(args.includes('info'))return 'linux';if(args[0]==='context')return 'npipe:////./pipe/dockerDesktopLinuxEngine';if(args.includes('image'))return 'sha256:'+'a'.repeat(64);if(args.includes('--label')){owner=args[args.indexOf('--label')+1].split('=')[1];return String(++count).repeat(64);}if(args.includes('inspect'))return owner;if(opts?.input?.includes('bluecode_schema_version'))return fail?'45':'46';if(opts?.input?.includes('count(*)'))return '4';return '';};return {calls,run,probe:async()=>{},load:()=> 'select 1;'};}
test('fresh isolated resources, pinned images and reverse owned cleanup',async()=>{const f=fixture();const db=await provision(f);assert.equal(db.restSecret.length,64);assert.equal(f.calls.filter(([a])=>a.includes('--pull=never')).length,2);assert.ok(f.calls.some(([a])=>a.includes('--internal')));assert.ok(f.calls.some(([a])=>a.includes('127.0.0.1:54042:3000')));db.cleanup();assert.deepEqual(f.calls.filter(([a])=>a.includes('rm')).map(([a])=>a.at(-1)),['4'.repeat(64),'3'.repeat(64),'2'.repeat(64),'1'.repeat(64)]);});
test('schema mismatch rolls back before REST startup',async()=>{const f=fixture(true);await assert.rejects(provision(f),/Schema mismatch/);assert.equal(f.calls.filter(([a])=>a.includes('run')).length,1);assert.equal(f.calls.filter(([a])=>a.includes('rm')).length,2);});
test('preflight failure creates nothing',async()=>{const f=fixture();await assert.rejects(provision({...f,probe:async()=>{throw Error('occupied');}}),/occupied/);assert.equal(f.calls.filter(([a])=>a.includes('run')||a.includes('create')).length,0);});

test('only REST has ingress and a loopback binding, both networks attached before startup',async()=>{
 const f=fixture(),db=await provision(f);
 const commands=f.calls.map(([args])=>args.slice(2));
 const [pg,rest]=commands.filter(a=>a.includes('--pull=never'));
 assert.equal(pg[pg.indexOf('--network')+1],db.network);
 assert.ok(!pg.includes('-p'));
 assert.equal(rest[rest.indexOf('--network')+1],db.ingress);
 assert.equal(rest[rest.indexOf('-p')+1],'127.0.0.1:54042:3000');
 assert.deepEqual(commands.slice(-3),[['network','connect',db.network,db.rest],['start',db.rest],['port',db.rest,'3000/tcp']]);
 db.cleanup();
});
