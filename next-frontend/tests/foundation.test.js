import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/shared/api/client.js';
import config from '../next.config.mjs';
import {readFileSync} from 'node:fs';
test('passive API rejects without dispatch',async()=>{await assert.rejects(api('/auth/me'),/disabled/);});
test('foundation is static export with no server proxy',()=>{assert.equal(config.output,'export');assert.equal(config.rewrites,undefined);});
test('no legacy router or runtime dependencies',()=>{const p=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));for(const name of ['vite','react-router','react-router-dom'])assert.equal({...p.dependencies,...p.devDependencies}[name],undefined);});
