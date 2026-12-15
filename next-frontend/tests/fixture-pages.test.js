import test from 'node:test';
import assert from 'node:assert/strict';
import {pageFixture} from '../api-fixture/pages.mjs';
import {fixtureBrowserOptions} from '../src/config/fixture-browser.js';
import {pipelinePage} from '../src/features/analytics/pipelineView.js';
test('synthetic pages preserve empty workspace and locked reports',()=>{assert.equal(pageFixture('/api/dashboard?view=founder',{}).counts.total,0);assert.equal(pipelinePage(pageFixture('/api/pipeline',{})),true);assert.equal(pageFixture('/api/reports',{}).eligibility.pilotReportReady,false);assert.equal(pageFixture('/api/prospects/discover',{}),undefined);});
test('browser fixture transport pins both origins',()=>{assert.throws(()=>fixtureBrowserOptions('http://localhost:5172',()=>{}));const o=fixtureBrowserOptions('http://127.0.0.1:5172',u=>u.href);assert.throws(()=>o.fixtureFetch('http://127.0.0.1:4000/api/dashboard'));assert.equal(o.fixtureFetch('http://127.0.0.1:4199/api/dashboard'),'http://127.0.0.1:4199/api/dashboard');});
