import test from 'node:test';
import assert from 'node:assert/strict';
import {openApiSpec} from '../src/docs-openapi.js';
test('active BC-01 API inventory and cookie security',()=>{
 const expected=["patch /api/decision-makers/{id}", "get /api/decision-makers", "get /api/leads/{id}", "get /api/leads", "get /api/prospects/{id}/decision-makers", "get /api/prospects/{id}/intelligence", "get /api/prospects/{id}", "get /api/prospects", "post /api/prospects/discovery-jobs/{id}/cancel", "get /api/prospects/discovery-jobs/{id}", "post /api/prospects/discover", "get /api/health", "get /api/ready", "post /api/auth/register", "post /api/auth/login", "get /api/auth/me", "post /api/auth/refresh", "post /api/auth/logout", "get /api/startup", "patch /api/startup", "get /api/settings", "patch /api/settings", "get /api/icp", "put /api/icp", "post /api/icp/approve", "post /api/onboarding/complete", "post /api/onboarding/dismiss-trial", "get /api/subscriptions/current", "post /api/subscriptions/claim-trial", "get /api/subscriptions/plans", "get /api/subscriptions/history", "post /api/subscriptions/cancel", "post /api/billing/checkout", "get /api/subscriptions/usage", "get /api/icp/profiles", "post /api/icp/profiles", "put /api/icp/profiles/{id}", "post /api/icp/profiles/{id}/approve"];
 assert.deepEqual(Object.entries(openApiSpec.paths).flatMap(([p,ms])=>Object.keys(ms).map(m=>`${m} ${p}`)).sort(),expected.sort());
 assert.equal(openApiSpec.components.securitySchemes.accessCookie.name,'bc_access');
 assert.equal(openApiSpec.paths['/api/auth/login'].post.parameters.find(p=>p.name==='X-CSRF-Token').required,true);
});
