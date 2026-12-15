import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingPayload,completeBooking} from '../src/features/onboarding/booking-api.js';
import {readFileSync} from 'node:fs';
const link='https://calendly.com/example';
test('booking payload only contains secure scheduling link',()=>{assert.deepEqual(bookingPayload(' '+link+' '),{startup:{bookingUrl:link}});for(const v of ['http://example.com','https://user:pass@example.com','https://','https://example.com/'+ 'x'.repeat(2048)])assert.throws(()=>bookingPayload(v));});
test('booking save precedes completion; unchanged link skips save',async()=>{const calls=[];const request=async(path,options)=>{calls.push([path,options]);return path.includes('startup')?{saved:true}:{completedAt:'2026-12-14T00:00:00Z'};};await completeBooking(link,'',request);assert.deepEqual(calls.map(x=>x[0]),['/startup?view=founder','/onboarding/complete']);assert.deepEqual(JSON.parse(calls[0][1].body),bookingPayload(link));calls.length=0;await completeBooking(link,link,request);assert.equal(calls.length,1);});
test('failed or unconfirmed save prevents completion',async()=>{for(const fail of [async()=>{throw Error('failed');},async()=>({})]){let count=0;await assert.rejects(completeBooking(link,'',(...args)=>{count++;return fail(...args);}));assert.equal(count,1);}});
test('booking completion stays passive even with unchanged link',async()=>{await assert.rejects(completeBooking(link,''),/disabled/);await assert.rejects(completeBooking(link,link),/disabled/);});
