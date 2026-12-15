import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {tourSteps,tourKey} from '../src/features/tour/steps.js';
test('tour covers unique existing founder routes with explanations',()=>{assert.equal(tourSteps.length,29);assert.equal(new Set(tourSteps.map(s=>s.path)).size,13);for(const s of tourSteps){assert.ok(existsSync(new URL('../src/app/(founder)'+s.path+'/page.js',import.meta.url)));assert.ok(s.title&&s.description&&s.target);}assert.match(tourKey,/v1$/);});

import {placeTour} from '../src/features/tour/placement.js';
test('tour positions beside target and clamps to viewport',()=>{
 const p=placeTour({left:20,top:100,width:200,height:50},320,200,1000,700);
 assert.equal(p.side,'right');assert.equal(p.left,236);assert.ok(p.top>=12);
 const q=placeTour({left:800,top:650,width:180,height:40},320,200,1000,700);
 assert.equal(q.side,'left');assert.ok(q.top+200<=688);
 const m=placeTour({left:0,top:40,width:390,height:60},366,220,390,800);
 assert.equal(m.side,'bottom');assert.equal(m.left,12);
});
test('tour uses bounded fallback when no side fits',()=>{
 const p=placeTour({left:0,top:0,width:390,height:700},366,300,390,700);
 assert.equal(p.side,'none');assert.ok(p.top>=12&&p.top+300<=688);
});

test('section tour resolves scoped targets and observes asynchronously loaded content',()=>{
 const source=readFileSync(new URL('../src/features/tour/WorkspaceTour.jsx',import.meta.url),'utf8');
 assert.match(source,/workspace-content \$\{step.target\}/);
 assert.match(source,/MutationObserver\(schedule\)/);
 assert.match(source,/changes.disconnect\(\)/);
 assert.equal(new Set(tourSteps.map(s=>s.path+':'+s.target)).size,tourSteps.length);
});

test('tour persists unfinished progress and exposes accessible step descriptions',()=>{
 const source=readFileSync(new URL('../src/features/tour/WorkspaceTour.jsx',import.meta.url),'utf8');
 assert.match(source,/Number.isInteger\(saved\)/);
 assert.match(source,/localStorage.removeItem\(tourKey\+'\.progress'\)/);
 assert.match(source,/aria-describedby="bc-tour-description"/);
 assert.match(source,/heading.current\?\.focus\(\{preventScroll:true\}\)/);
});

test('tour uses smooth scrolling and visual-only navigation with cancellation',()=>{
 const source=readFileSync(new URL('../src/features/tour/WorkspaceTour.jsx',import.meta.url),'utf8');
 assert.match(source,/scrollIntoView.*'smooth'/);
 assert.match(source,/prefers-reduced-motion/);
 assert.match(source,/setTimeout\(advance,950\)/);
 assert.match(source,/clearTimeout\(transition.current\)/);
 assert.match(source,/if\(locked.current\)return/);
 assert.doesNotMatch(source,/\.click\(/);
});
