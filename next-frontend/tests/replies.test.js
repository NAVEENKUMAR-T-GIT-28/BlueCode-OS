import test from 'node:test';
import assert from 'node:assert/strict';
import {replyEvents,replyPayload} from '../src/features/outreach/reply-policy.mjs';
const message={id:'m',thread_id:'t',recipient:'a@example.com',submission:'SUBMITTED',mail_observations:[{kind:'REPLIED',event_key:'e'}]};
const input={message,eventKey:'e',body:' hello ',requestId:'12345678-1234-4234-8234-123456789abc',deliveryBlocked:false,connected:true,dirty:false};
test('manual reply requires persisted incoming observation',()=>{assert.equal(replyEvents(message,'e'),true);assert.equal(replyEvents(message,'other'),false);assert.equal(replyEvents({...message,submission:'DELIVERY_UNKNOWN'},'e'),false);});
test('manual reply exact backend payload',()=>assert.deepEqual(replyPayload(input),{action:'reply',confirm:true,eventKey:'e',body:'hello',requestId:input.requestId}));
test('reply fails closed for locked, disconnected or dirty state',()=>{for(const extra of [{deliveryBlocked:true},{connected:false},{dirty:true},{deliveryBlocked:undefined}])assert.throws(()=>replyPayload({...input,...extra}));});
test('reply rejects empty oversized or invalid request identity',()=>{for(const extra of [{body:' '},{body:'a'.repeat(10001)},{requestId:'bad'}])assert.throws(()=>replyPayload({...input,...extra}));});
