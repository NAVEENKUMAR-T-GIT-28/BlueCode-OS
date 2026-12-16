import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {api} from '../src/shared/api/client.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('native discovery and ICP routes replace placeholders',()=>{for(const route of ['prospects','leads','decision-makers','icp-builder','icp-review']){const s=read('src/app/(founder)/'+route+'/page.js');assert.doesNotMatch(s,/PendingFeature/);assert.match(s,/Suspense/);}assert.match(read('src/app/(founder)/layout.js'),/FounderShell/);});
test('discovery provider operations stay passive',async()=>{assert.match(read('src/features/discovery/Discovery.jsx'),/const localLive=liveApiEnabled/);await assert.rejects(api('/prospects/discover',{method:'POST'}),/disabled/i);});
