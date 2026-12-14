import test from 'node:test';
import assert from 'node:assert/strict';
import {openApiSpec} from '../src/docs-openapi.js';
test('active BC-01 API inventory and cookie security',()=>{
 const expected=["get /api/dashboard","get /api/pipeline","get /api/reports","get /api/follow-ups","get /api/follow-ups/automation/status","get /api/follow-ups/{id}","patch /api/follow-ups/{id}","get /api/outreach","get /api/outreach/{id}","post /api/outreach/generate","post /api/outreach/revisions","post /api/outreach/messages/{id}/sync","get /api/mail/track/open/{token}.gif","get /api/mail/track/click/{token}/{link}","get /api/outreach/track/open/{token}.gif","get /api/outreach/track/click/{token}/{link}","get /api/mail/auth/status", "post /api/mail/auth/connect", "get /api/mail/auth/callback", "post /api/mail/auth/disconnect", "patch /api/decision-makers/{id}", "get /api/decision-makers", "get /api/leads/{id}", "get /api/leads", "get /api/prospects/{id}/decision-makers", "get /api/prospects/{id}/intelligence", "get /api/prospects/{id}", "get /api/prospects", "post /api/prospects/{id}/decision-makers", "post /api/prospects/discovery-jobs/{id}/cancel", "get /api/prospects/discovery-jobs/{id}", "post /api/prospects/discover", "get /api/health", "get /api/ready", "post /api/auth/register", "post /api/auth/login", "post /api/auth/forgot-password", "post /api/auth/verify-otp", "post /api/auth/reset-password", "get /api/auth/me", "post /api/auth/refresh", "post /api/auth/logout", "get /api/startup", "patch /api/startup", "get /api/settings", "patch /api/settings", "get /api/icp", "put /api/icp", "post /api/icp/approve", "post /api/onboarding/complete", "post /api/onboarding/dismiss-trial", "get /api/subscriptions/current", "post /api/subscriptions/claim-trial", "get /api/subscriptions/plans", "get /api/subscriptions/history", "post /api/subscriptions/cancel", "post /api/billing/checkout", "get /api/subscriptions/usage", "get /api/icp/profiles", "post /api/icp/profiles", "put /api/icp/profiles/{id}", "post /api/icp/profiles/{id}/approve"];
 assert.deepEqual(Object.entries(openApiSpec.paths).flatMap(([p,ms])=>Object.keys(ms).map(m=>`${m} ${p}`)).sort(),expected.sort());
 const lookup=openApiSpec.paths['/api/prospects/{id}/decision-makers'].post;
 assert.deepEqual(lookup.security,[{accessCookie:[]}]);
 assert.equal(lookup.parameters.find(p=>p.name==='X-CSRF-Token').required,true);
 assert.deepEqual(lookup.requestBody.content['application/json'].schema.required,['evaluationId']);
 assert.equal(lookup.requestBody.content['application/json'].schema.additionalProperties,false);
 assert.equal(openApiSpec.components.securitySchemes.accessCookie.name,'bc_access');
 assert.equal(openApiSpec.paths['/api/auth/login'].post.parameters.find(p=>p.name==='X-CSRF-Token').required,true);
});
