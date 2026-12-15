import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('mobile navigation isolates background and closes at desktop breakpoint',()=>{
 const shell=read('src/components/founder-shell.jsx');
 assert.match(shell,/bc-topbar" inert=\{open\}/);
 assert.match(shell,/bc-scroll" key=\{path\} inert=\{open\}/);
 assert.match(shell,/matchMedia\('\(min-width: 901px\)'\)/);
 assert.match(shell,/removeEventListener\('change',change\)/);
});
test('tour closes native modal before restoring focus and keeps mobile targets usable',()=>{
 assert.match(read('src/features/tour/WorkspaceTour.jsx'),/dialog.current\?\.close\(\);setIndex\(null\);trigger.current\?\.focus\(\)/);
 assert.match(read('src/features/tour/tour.css'),/\.bc-tour-actions button\{min-height:44px\}/);
});
