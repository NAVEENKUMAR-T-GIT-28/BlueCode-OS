import test from 'node:test';
import assert from 'node:assert/strict';
import { advance } from '../src/modules/followups/workflow.js';
import { config } from '../src/modules/followups/config.js';

function fixture(overrides = {}) {
  let now = Date.UTC(2026,0,1);
  const row = {stage:1,status:'new',approved:false,original_sent_at:new Date(now).toISOString(),...overrides};
  const sent = [];
  const io = {
    save: async changes => Object.assign(row,changes),
    inspect: async () => ({}),
    deliver: async () => { sent.push(row.stage); return new Date(now).toISOString(); },
  };
  return {row,io,sent, tick:() => advance(row,io,()=>now), wait: ms => {now += ms;}};
}

test('original submission waits, requires review, sends once and finishes after the final check',async()=>{
  const f=fixture();
  await f.tick();
  f.wait(config.delays[0]*1000-1);
  await f.tick();
  assert.equal(f.row.status,'waiting');
  f.wait(1); await f.tick();
  assert.equal(f.row.status,'due');
  assert.deepEqual(f.sent,[]);
  f.row.approved=true;f.row.revision_id='one';f.row.next_at=new Date(0).toISOString();await f.tick();
  assert.deepEqual(f.sent,[]);
  f.row.send_revision='one'; f.row.next_at=new Date(0).toISOString(); await f.tick();
  assert.equal(f.row.stage,2);
  await f.tick(); assert.deepEqual(f.sent,[1]);
  f.wait(config.delays[1]*1000); await f.tick();
  assert.equal(f.row.status,'due');assert.deepEqual(f.sent,[1]);
  Object.assign(f.row,{revision_id:'two',send_revision:'two',approved:true,next_at:new Date(0).toISOString()});
  await f.tick();assert.deepEqual(f.sent,[1,2]);
  f.wait(config.delays[1]*1000);await f.tick();
  assert.equal(f.row.status,'completed_no_reply');assert.deepEqual(f.sent,[1,2]);
});
for (const stage of [1,2,3]) {
  test('a reply stops stage '+stage,async()=>{
    const f=fixture({stage,status:'waiting',approved:true,next_at:new Date(0).toISOString()});
    f.io.inspect=async()=>({stop:'replied'});
    await f.tick();
    assert.equal(f.row.status,'replied');
    assert.deepEqual(f.sent,[]);
  });
}
for (const status of ['paused','cancelled','replied','completed_no_reply']) {
  test(status+' sequences do no work',async()=>{
    const f=fixture({status,approved:true});
    f.io.inspect=()=>assert.fail('inspection on an inactive sequence');
    await f.tick(); assert.deepEqual(f.sent,[]);
  });
}
test('a failed Gmail check leaves the persisted stage retryable',async()=>{
  const f=fixture({status:'due',approved:true,next_at:new Date(0).toISOString()});
  f.io.inspect=async()=>{throw new Error('Mailbox unavailable');};
  await assert.rejects(f.tick,/Mailbox unavailable/);
  assert.equal(f.row.stage,1);assert.deepEqual(f.sent,[]);
  const restarted=fixture({...structuredClone(f.row),send_revision:'one',revision_id:'one'});
  await restarted.tick();assert.deepEqual(restarted.sent,[1]);
});
test('permanent ineligibility cancels a scheduled send',async()=>{
  const f=fixture({status:'due',approved:true,next_at:new Date(0).toISOString()});
  f.io.inspect=async()=>({stop:'cancelled'});
  await f.tick();assert.equal(f.row.status,'cancelled');assert.deepEqual(f.sent,[]);
});

test('unapproved draft remains due after two checks',async()=>{
  const f=fixture(); let reads=0;
  f.io.inspect=async()=>{reads++; return {};};
  await f.tick(); f.wait(config.delays[0]*1000); await f.tick();
  await f.tick(); assert.equal(reads,1);
  f.wait(config.delays[1]*1000); await f.tick(); await f.tick();
  assert.equal(reads,2); assert.equal(f.row.status,'due'); assert.deepEqual(f.sent,[]);
});

test('invalid schedules and stages fail closed before inspection or delivery',async()=>{
  for(const overrides of [{next_at:null},{next_at:'invalid'},{stage:0},{stage:4},{stage:'1'}]){
    const f=fixture({status:'due',approved:true,revision_id:'one',send_revision:'one',next_at:new Date(0).toISOString(),...overrides});
    f.io.inspect=()=>assert.fail('invalid claim inspected');
    await assert.rejects(f.tick,/Invalid follow-up/);
    assert.deepEqual(f.sent,[]);
  }
});
