import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('workspace shell and landing page omit obsolete migration labels',()=>{
 for(const path of ['src/components/founder-shell.jsx','src/app/page.js'])assert.doesNotMatch(read(path),/Passive development|API disabled|Passive preview|NX-01|Next\.js migration|Local integration/);
 assert.match(read('src/components/founder-shell.jsx'),/Founder workspace/);
});
test('synthetic workspace warnings remain explicit',()=>{assert.match(read('src/features/auth/AuthProvider.jsx'),/Synthetic data/);assert.match(read('src/features/auth/AuthProvider.jsx'),/Synthetic API fixture/);});
