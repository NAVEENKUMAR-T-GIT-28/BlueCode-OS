import {openApiSpec} from '../src/docs-openapi.js';
import assert from 'node:assert/strict';
assert.equal(openApiSpec.openapi,'3.0.3');
assert.equal(openApiSpec.components.securitySchemes.accessCookie.in,'cookie');
for(const [path,methods] of Object.entries(openApiSpec.paths)){assert.ok(path.startsWith('/api/'));for(const op of Object.values(methods)){assert.ok(op.summary && op.responses && Array.isArray(op.security));}}
console.log('OpenAPI structural validation passed');
