'use strict';

const express = require('express');
const path = require('node:path');
const { cleanRows } = require('./cleaning');

const worseningThreshold = 0.0025;

function shiftDate(date, days) {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function reportingWindow(rows) {
  const to = rows.reduce((latest, { date }) => date > latest ? date : latest, '');
  return to ? { from: shiftDate(to, -6), to } : { from: null, to: null };
}

function isIsoDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function sumTraffic(rows) {
  let requests = 0;
  let errors = 0;
  for (const row of rows) {
    if (row.requests !== null && row.errors !== null) {
      requests += row.requests;
      errors += row.errors;
    }
  }
  return { requests, errors };
}

function errorRate({ requests, errors }) {
  return requests > 0 ? errors / requests : null;
}

function summarizeService(service, rows) {
  const traffic = sumTraffic(rows);
  let peakLatency = null;
  for (const row of rows) {
    if (row.p95_ms !== null && (peakLatency === null || row.p95_ms > peakLatency.p95_ms)) {
      peakLatency = { p95_ms: row.p95_ms, date: row.date };
    }
  }

  return {
    service,
    requests: traffic.requests,
    error_rate: errorRate(traffic),
    peak_daily_p95: peakLatency,
  };
}

function worseningServices(byService, window) {
  if (!window.to) return [];
  const previousStart = shiftDate(window.to, -5);
  if (window.from > previousStart) return [];
  const recentStart = shiftDate(window.to, -2);

  const flags = [];
  for (const [service, rows] of byService) {
    const previous = errorRate(sumTraffic(rows.filter(
      ({ date }) => date >= previousStart && date < recentStart,
    )));
    const recent = errorRate(sumTraffic(rows.filter(({ date }) => date >= recentStart)));
    if (previous === null || recent === null) continue;

    const increase = recent - previous;
    if (increase + Number.EPSILON >= worseningThreshold) {
      flags.push({ service, previous_error_rate: previous, recent_error_rate: recent, increase });
    }
  }
  return flags.sort((a, b) => b.increase - a.increase || a.service.localeCompare(b.service));
}

function createApp(sourceRows) {
  const { rows, issues } = cleanRows(sourceRows);
  const services = [...new Set(rows.map(({ service }) => service))].sort();
  const defaultWindow = reportingWindow(rows);
  const app = express();

  app.get('/api/services', (_req, res) => {
    res.json({ services });
  });

  app.get('/api/summary', (req, res) => {
    const { service = '', from, to } = req.query;
    if (typeof service !== 'string') {
      return res.status(400).json({ error: 'Provide a single service name.' });
    }

    const hasDateFilter = from !== undefined || to !== undefined;
    if (hasDateFilter && (!isIsoDate(from) || !isIsoDate(to) || from > to)) {
      return res.status(400).json({ error: 'Provide both dates in YYYY-MM-DD order, from earliest to latest.' });
    }
    const window = hasDateFilter ? { from, to } : defaultWindow;
    const selected = service.trim().toLowerCase();
    const matches = (row) => (
      row.date >= window.from && row.date <= window.to &&
      (!selected || row.service === selected)
    );

    const byService = new Map();
    for (const row of rows.filter(matches)) {
      if (!byService.has(row.service)) byService.set(row.service, []);
      byService.get(row.service).push(row);
    }
    const summaries = services.filter((name) => byService.has(name))
      .map((name) => summarizeService(name, byService.get(name)));
    const scopedIssues = issues.filter(matches);

    res.json({
      window,
      services: summaries,
      worsening_services: worseningServices(byService, window),
      data_quality: { count: scopedIssues.length, issues: scopedIssues },
    });
  });

  app.use(express.static(path.join(__dirname, 'public')));

  return app;
}

const app = createApp(require('./data/service-usage.json'));

if (require.main === module) {
  app.listen(3000, () => {
    console.log('Service usage dashboard listening on http://localhost:3000');
  });
}

module.exports = app;
module.exports.createApp = createApp;
