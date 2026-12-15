import test from 'node:test';
import assert from 'node:assert/strict';
import {settingsPayload,saveSettings} from '../src/features/settings/settings-api.js';
import {periodMatches,periodDays} from '../src/features/subscriptions/subscriptionView.js';
import {readFileSync} from 'node:fs';
const base={startup:{companyName:'Example',product:'Product',problemSolved:'Problem'},account:{name:'Founder'},bookingUrl:'https://example.com',notificationPreferences:{campaignCompletion:false}};
test('settings sends changed allowed fields only',()=>assert.deepEqual(settingsPayload(base,{...base.startup,companyName:'New',setupComplete:true},{...base.account,email:'ignored'},base.bookingUrl,{campaignCompletion:true}),{startup:{companyName:'New'},account:{},notificationPreferences:{campaignCompletion:true}}));
test('settings rejects missing base and insecure booking',()=>{assert.throws(()=>settingsPayload({},base.startup,base.account,'',{}));assert.throws(()=>settingsPayload(base,base.startup,base.account,'http://example.com',{}));});
test('settings validates changed offering and leaves historical offering alone',()=>{assert.throws(()=>settingsPayload(base,{...base.startup,product:'x'.repeat(601)},base.account,base.bookingUrl,{}));const old={...base,startup:{...base.startup,product:'x'.repeat(601)}};assert.deepEqual(settingsPayload(old,old.startup,old.account,old.bookingUrl,{}).startup,{});});
test('settings write blocked in passive mode',async()=>assert.rejects(saveSettings({startup:{}}),/passive/));
test('subscription usage requires matching active period',()=>{const s={started_at:'2026-01-01',ends_at:'2026-02-01'};assert.equal(periodMatches(s,{active:true,periodStart:s.started_at,periodEnd:s.ends_at}),true);assert.equal(periodMatches(s,{active:false,periodStart:s.started_at,periodEnd:s.ends_at}),false);assert.equal(periodDays('invalid'),null);});
test('settings and plans lazy loaded; subscription action locked',()=>{const r=readFileSync(new URL('../src/app/(founder)/settings/page.js',import.meta.url),'utf8');assert.match(r,/features\/settings\/SettingsPage/);assert.match(readFileSync(new URL("../src/app/(founder)/plans-pricing/page.js",import.meta.url),"utf8"),/features\/subscriptions\/PlansPricing/);assert.match(readFileSync(new URL('../src/features/subscriptions/PlansPricing.jsx',import.meta.url),'utf8'),/typeof auth.trialAction!==\x27function\x27\|\|actionLock.current/);});

test('subscription allowances preserve server balances and reject missing or duplicate categories',async()=>{
 const {allowance}=await import('../src/features/subscriptions/subscriptionView.js');
 const row={category:'prospects',limit:400,consumed:10,reserved:0,remaining:390};
 const usage={active:true,categories:[row,{category:'reply',limit:600,consumed:0,reserved:0,remaining:600}]};
 assert.deepEqual(allowance(usage,'prospects'),{limit:400,consumed:10,reserved:0,remaining:390});
 assert.equal(allowance(usage,'reply').remaining,600);
 assert.equal(allowance(usage,'emails'),null);
 assert.equal(allowance({...usage,categories:[row,row]},'prospects'),null);
 assert.equal(allowance({...usage,categories:[{...row,remaining:391}]},'prospects'),null);
 assert.equal(allowance({...usage,active:false},'prospects'),null);
});
test('subscription presentation does not invent prices, dates or billing interval',async()=>{
 const {planPrice,planValue,formatDate}=await import('../src/features/subscriptions/subscriptionView.js');
 assert.equal(planPrice(0),'₹0');assert.equal(planPrice(10000),'₹10,000');assert.equal(planPrice(null),'Unavailable');assert.equal(planValue(undefined),'Unavailable');assert.equal(formatDate('invalid'),'Unavailable');
 const source=readFileSync(new URL('../src/features/subscriptions/PlansPricing.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(source,/per month/);assert.match(source,/Billing interval not specified/);
 for(const endpoint of ['/subscriptions/plans','/subscriptions/current','/subscriptions/history?page=','/subscriptions/usage'])assert.ok(source.includes(endpoint));
 assert.ok(source.indexOf('className="panel pricing-usage-panel"')<source.indexOf('id="available-plans"'));
});
test('subscription usage rejects a mismatched subscription identifier when available',()=>{
 const s={id:'a',started_at:'2026-12-14',ends_at:'2026-12-29'};
 assert.equal(periodMatches(s,{active:true,subscriptionId:'b',periodStart:s.started_at,periodEnd:s.ends_at}),false);
});

test('pricing retains active trial and hides ineligible expired trial',async()=>{
 const {visiblePlans}=await import('../src/features/subscriptions/subscriptionView.js');
 const plans=['trial','starter','growth','pro'].map(code=>({code}));
 assert.equal(visiblePlans(plans,{active:true,subscription:{plan_code:'trial'},trialEligible:false}).length,4);
 assert.equal(visiblePlans(plans,{active:false,subscription:{plan_code:'trial'},trialEligible:false}).length,3);
 assert.equal(visiblePlans(plans,{trialEligible:true}).length,4);
 assert.equal(visiblePlans(plans,{trialEligible:true,trialOfferDismissed:true}).length,3);
 assert.equal(visiblePlans(plans.slice(1),{active:true,subscription:{plan_code:'trial'}}).length,3);
});
