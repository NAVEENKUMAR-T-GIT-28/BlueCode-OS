import test from 'node:test';
import assert from 'node:assert/strict';
import {API_BASE,PREVIEW_PORT,FOUNDER_PORT} from '../src/config/ports.js';
import {api} from '../src/shared/api/client.js';
import {liveApiEnabled} from '../src/config/passive.js';
test('canonical ports preserve passive API lock',async()=>{
 assert.equal(API_BASE,'http://127.0.0.1:4000/api');assert.equal(PREVIEW_PORT,5172);assert.equal(FOUNDER_PORT,5173);
 assert.equal(liveApiEnabled,false);await assert.rejects(api('/auth/me'),/disabled/);
});
