import test from 'node:test';
import assert from 'node:assert/strict';
import {cacheScope,queryDefaults,retireCache} from '../src/shared/query/session-cache.js';
import {readFileSync} from 'node:fs';
const data={user:{id:'u',startupId:'s',role:'owner'}};
test('cache scope fails closed for passive pending and invalid sessions',()=>{for(const a of [{passive:true,data},{loading:true,data},{error:{status:401},data},{},{data:{user:{role:'admin'}}}])assert.equal(cacheScope(a),null);});
test('cache scope changes even for a new session of the same owner',()=>{assert.equal(cacheScope({data}),data);assert.notEqual(cacheScope({data:{...data}}),data);});
test('cache retirement cancels before clearing and disables retries',async()=>{const calls=[];await retireCache({cancelQueries(){calls.push('cancel');return Promise.resolve();},clear(){calls.push('clear');}});assert.deepEqual(calls,['cancel','clear']);assert.equal(queryDefaults().queries.retry,false);assert.equal(queryDefaults().mutations.retry,false);});
test('provider is mounted inside auth and rotates clients by scope',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');assert.match(read('src/features/auth/AuthProvider.jsx'),/<SessionQueryProvider auth=\{value\}>\{children\}<\/SessionQueryProvider>/);assert.match(read('src/shared/query/SessionQueryProvider.jsx'),/new QueryClient.*\[scope\]/);});
