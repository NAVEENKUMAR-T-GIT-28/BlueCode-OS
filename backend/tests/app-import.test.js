import test from 'node:test';
import { openApiSpec } from '../src/docs-openapi.js';
import assert from 'node:assert/strict';

// Set environment before importing the application graph (including the Supabase client).
process.env.JWT_SECRET ||= 'test-only-secret-that-is-at-least-thirty-two-characters';
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key';

const { createApp } = await import('../src/app.js');
const { printStartupSummary } = await import('../src/bootstrap/startupLogger.js');

test('startup summary lists mounted routes including both tracking URL prefixes', (t) => {
  const app = createApp({ nodeEnv: 'test', corsOrigins: [] });
  const output = t.mock.method(console, 'log', () => {});
  printStartupSummary(app, { nodeEnv: 'test' });
  const lines = output.mock.calls.map(call => call.arguments[0]);
  const rows = lines.filter(line => /^│ \d+\./.test(line)).map(line => {
    const [, , , method, , path, audience] = line.split('│').map(cell => cell.trim());
    if (path.startsWith('/api/outreach/track/') || path.startsWith('/api/mail/track/')) {
      assert.equal(audience, 'Private');
    } else if (path.startsWith('/api/outreach/') || path.startsWith('/api/mail/auth/')) {
      assert.equal(audience, 'Public');
    }
    return `${method} ${path}`;
  });
  for (const expected of [
    'POST /api/mail/auth/connect', 'POST /api/mail/auth/disconnect', 'GET /api/mail/auth/callback',
    'GET /api/health', 'POST /api/outreach/', 'GET /api/outreach/:id',
    'POST /api/outreach/messages/:id/sync', 'GET /api/outreach/track/open/:token.gif',
    'GET /api/mail/track/click/:token/:link',
  ]) assert.ok(rows.includes(expected), expected);
  const outreach = lines.filter(line => /^│ \d+\./.test(line) && line.split('│')[2].trim() === 'Outreach')
    .map(line => line.split('│').map(cell => cell.trim()))
    .map(([, , , method, , path]) => `${method} ${path}`);
  assert.deepEqual(outreach.sort(), [
    'GET /api/outreach/', 'GET /api/outreach/approval-status', 'GET /api/outreach/sample-drafts', 'GET /api/outreach/batches', 'POST /api/outreach/', 'GET /api/outreach/:id', 'PATCH /api/outreach/:id',
    'POST /api/outreach/ai/generate/:id',
    'POST /api/outreach/messages/:id/sync',
  ].sort());
  const documented = new Set(Object.entries(openApiSpec.paths).flatMap(([path, item]) =>
    Object.keys(item).filter(key => ['get','post','patch','delete','put','options','head','trace'].includes(key))
      .map(method => method.toUpperCase() + ' ' + path)));
  const mounted = rows.flatMap(row => {
    const normalized = row.replace(/:([a-zA-Z0-9_]+)/g, '{$1}').replace(/\/$/, '').replace('*', '{remainingPath}');
    return normalized.startsWith('ALL ') ? ['GET','POST','PATCH','DELETE','PUT','OPTIONS','HEAD','TRACE']
      .map(method => normalized.replace(/^ALL/, method)) : [normalized];
  });
  assert.deepEqual(new Set(mounted), documented);
  assert.equal(new Set(rows).size, rows.length);
  assert.ok(lines.some(line => line.trim() === `Total: ${rows.length} endpoints`));
});

test('application imports and composes every module without startup import errors', async () => {
  const app = createApp({ port: 0, nodeEnv: 'test', corsOrigins: [], trustProxy: false });
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  try {
    const address = server.address();
    const health = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'ok');

    const missing = await fetch(`http://127.0.0.1:${address.port}/api/no-such-route`);
    assert.equal(missing.status, 404);
    const body = await missing.json();
    assert.equal(typeof body.error, 'string');
    assert.equal(body.code, 'ROUTE_NOT_FOUND');
    assert.ok(body.requestId);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
