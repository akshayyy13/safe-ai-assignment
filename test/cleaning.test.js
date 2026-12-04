'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { cleanRows } = require('../cleaning');

const sample = {
  date: '2026-10-19',
  service: 'payments-api',
  region: 'ap-south-1',
  requests: 95398,
  errors: 445,
  p95_ms: 183,
  cost_usd: 96.98,
};

test('normalizes service names and logs the original name without mutating the input', () => {
  const source = Object.freeze({ ...sample, service: ' Payments-API ' });

  const { rows, issues } = cleanRows(Object.freeze([source]));

  assert.deepEqual(rows, [sample]);
  assert.deepEqual(issues, [{
    type: 'service_normalized',
    row: 1,
    date: sample.date,
    service: 'payments-api',
    field: 'service',
    before: ' Payments-API ',
    after: 'payments-api',
  }]);
});

test('corrects the documented mislabel before deduplication', () => {
  const mislabeled = { ...sample, service: 'Payments-API', requests: 588035, p95_ms: 46 };
  const similar = { ...mislabeled, date: '2026-10-20', service: 'payments-api' };

  const { rows, issues } = cleanRows([sample, mislabeled, similar]);

  assert.deepEqual(rows, [sample, { ...mislabeled, service: 'web-gateway' }, similar]);
  assert.deepEqual(issues.map(({ type }) => type), ['service_normalized', 'service_corrected']);
  assert.deepEqual(issues[1], {
    type: 'service_corrected',
    row: 2,
    date: sample.date,
    service: 'web-gateway',
    field: 'service',
    before: 'payments-api',
    after: 'web-gateway',
  });
});

test('keeps the first duplicate key and logs every discarded row before numeric validation', () => {
  const { rows, issues } = cleanRows([sample, { ...sample }, { ...sample, cost_usd: -1 }]);

  assert.deepEqual(rows, [sample]);
  assert.deepEqual(issues, [2, 3].map((row) => ({
    type: 'duplicate_removed',
    row,
    date: sample.date,
    service: sample.service,
    keptRow: 1,
  })));
});

test('sets negative cost to null and keeps the rest of the row', () => {
  const source = { ...sample, date: '2026-10-09', service: 'search', cost_usd: -130.28 };
  const { rows, issues } = cleanRows([source]);

  assert.deepEqual(rows, [{ ...source, cost_usd: null }]);
  assert.deepEqual(issues, [{
    type: 'invalid_numeric',
    row: 1,
    date: source.date,
    service: source.service,
    field: 'cost_usd',
    before: -130.28,
    after: null,
  }]);
});

test('keeps null latency and logs both affected dates and services', () => {
  const sources = [
    { ...sample, date: '2026-10-05', service: 'media-resize', p95_ms: null },
    { ...sample, date: '2026-10-15', service: 'auth-api', p95_ms: null },
  ];
  const { rows, issues } = cleanRows(sources);

  assert.deepEqual(rows, sources);
  assert.deepEqual(issues, sources.map(({ date, service }, index) => ({
    type: 'invalid_numeric',
    row: index + 1,
    date,
    service,
    field: 'p95_ms',
    before: null,
    after: null,
  })));
});

test('validates request and error counts without discarding valid zero values', () => {
  const source = { ...sample, requests: 0, errors: -1, cost_usd: '96.98' };
  const { rows, issues } = cleanRows([source]);

  assert.deepEqual(rows, [{ ...source, errors: null, cost_usd: null }]);
  assert.deepEqual(issues.map(({ field }) => field), ['errors', 'cost_usd']);
});
