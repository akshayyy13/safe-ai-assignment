'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { after, before, test } = require('node:test');
const productionApp = require('../server');
const { createApp } = productionApp;

const base = { service: 'gateway', requests: 100, errors: 10, p95_ms: 120, cost_usd: 1 };
const rows = [
  { ...base, date: '2026-10-01', service: 'legacy' },
  { ...base, date: '2026-10-23', p95_ms: 1000, cost_usd: -1 },
  { ...base, date: '2026-10-24' },
  { ...base, date: '2026-10-29', service: ' Gateway ', requests: 900, errors: 9, p95_ms: 200 },
  { ...base, date: '2026-10-30', requests: 500, errors: -1, p95_ms: null },
  { ...base, date: '2026-10-30', service: 'reports', requests: 0, errors: 0, p95_ms: null },
  { ...base, date: '2026-10-25', service: 'search' },
  { ...base, date: '2026-10-27', service: 'search', requests: 900, errors: 9 },
  { ...base, date: '2026-10-28', service: 'search', errors: 0 },
  { ...base, date: '2026-10-30', service: 'search', requests: 900, errors: 45 },
];

let server;
let origin;

before(async () => {
  server = createApp(rows).listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  if (!server?.listening) return;
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeIdleConnections?.();
  });
});

test('exports the Express request handler for hosted runtimes', () => {
  assert.equal(typeof productionApp, 'function');
});

test('serves the dashboard page at the root URL', async () => {
  const response = await fetch(`${origin}/`);

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/html/);
  assert.match(await response.text(), /<select id="service-filter"/);
});

test('lists all cleaned services, including those outside the default window', async () => {
  const response = await fetch(`${origin}/api/services`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { services: ['gateway', 'legacy', 'reports', 'search'] });
});

test('returns weighted error rate, peak daily p95, and scoped quality issues', async () => {
  const response = await fetch(`${origin}/api/summary?service=%20Gateway%20`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.window, { from: '2026-10-24', to: '2026-10-30' });
  assert.deepEqual(body.services, [{
    service: 'gateway',
    requests: 1000,
    error_rate: 19 / 1000,
    peak_daily_p95: { p95_ms: 200, date: '2026-10-29' },
  }]);
  assert.equal(body.data_quality.count, 3);
  assert.deepEqual(body.data_quality.issues.map(({ field }) => field), ['service', 'errors', 'p95_ms']);
  assert.deepEqual(body.worsening_services, []);
});

test('returns all services in the window and a null rate for zero eligible requests', async () => {
  const response = await fetch(`${origin}/api/summary`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.services.map(({ service }) => service), ['gateway', 'reports', 'search']);
  assert.equal(body.services[1].requests, 0);
  assert.equal(body.services[1].error_rate, null);
  assert.equal(body.services[1].peak_daily_p95, null);
  assert.equal(body.data_quality.count, 4);
});

test('flags a weighted increase even when the average of the daily rates falls', async () => {
  const response = await fetch(`${origin}/api/summary`);
  const { worsening_services: flags } = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(flags, [{
    service: 'search',
    previous_error_rate: 19 / 1000,
    recent_error_rate: 45 / 1000,
    increase: 45 / 1000 - 19 / 1000,
  }]);
});

test('returns an empty result for a service without rows in the window', async () => {
  const response = await fetch(`${origin}/api/summary?service=legacy`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    window: { from: '2026-10-24', to: '2026-10-30' },
    services: [],
    worsening_services: [],
    data_quality: { count: 0, issues: [] },
  });
});

test('combines inclusive dates with the service filter and scopes the quality issues', async () => {
  const response = await fetch(`${origin}/api/summary?from=2026-10-23&to=2026-10-24&service=gateway`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.window, { from: '2026-10-23', to: '2026-10-24' });
  assert.deepEqual(body.services, [{
    service: 'gateway',
    requests: 200,
    error_rate: 0.1,
    peak_daily_p95: { date: '2026-10-23', p95_ms: 1000 },
  }]);
  assert.deepEqual(body.worsening_services, []);
  assert.equal(body.data_quality.count, 1);
  assert.equal(body.data_quality.issues[0].field, 'cost_usd');
});

test('returns an empty result for a valid date range outside the dataset', async () => {
  const response = await fetch(`${origin}/api/summary?from=2026-11-01&to=2026-11-01`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.services, []);
  assert.deepEqual(body.worsening_services, []);
  assert.deepEqual(body.data_quality, { count: 0, issues: [] });
});

test('rejects partial, repeated, impossible, and reversed date ranges', async () => {
  for (const query of [
    'from=2026-10-24',
    'from=2026-10-01&from=2026-10-24&to=2026-10-30',
    'from=2026-02-30&to=2026-10-30',
    'from=2026-10-30&to=2026-10-24',
  ]) {
    const response = await fetch(`${origin}/api/summary?${query}`);
    assert.equal(response.status, 400, query);
    assert.equal(typeof (await response.json()).error, 'string');
  }
});
