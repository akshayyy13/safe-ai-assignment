'use strict';

const express = require('express');
const path = require('node:path');
const { cleanRows } = require('./cleaning');

function reportingWindow(rows) {
  const to = rows.reduce((latest, { date }) => date > latest ? date : latest, '');
  if (!to) return { from: null, to: null };

  const start = new Date(to);
  start.setUTCDate(start.getUTCDate() - 6);
  return { from: start.toISOString().slice(0, 10), to };
}

function summarizeService(service, rows) {
  let requests = 0;
  let errors = 0;
  let peakLatency = null;

  for (const row of rows) {
    if (row.requests !== null && row.errors !== null) {
      requests += row.requests;
      errors += row.errors;
    }
    if (row.p95_ms !== null && (peakLatency === null || row.p95_ms > peakLatency.p95_ms)) {
      peakLatency = { p95_ms: row.p95_ms, date: row.date };
    }
  }

  return {
    service,
    requests,
    error_rate: requests > 0 ? errors / requests : null,
    peak_daily_p95: peakLatency,
  };
}

function createApp(sourceRows) {
  const { rows, issues } = cleanRows(sourceRows);
  const services = [...new Set(rows.map(({ service }) => service))].sort();
  const window = reportingWindow(rows);
  const app = express();

  app.get('/api/services', (_req, res) => {
    res.json({ services });
  });

  app.get('/api/summary', (req, res) => {
    const { service = '' } = req.query;
    if (typeof service !== 'string') {
      return res.status(400).json({ error: 'Provide a single service name.' });
    }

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
      data_quality: { count: scopedIssues.length, issues: scopedIssues },
    });
  });

  app.use(express.static(path.join(__dirname, 'public')));

  return app;
}

if (require.main === module) {
  const sourceRows = require('./data/service-usage.json');
  createApp(sourceRows).listen(3000, () => {
    console.log('Service usage dashboard listening on http://localhost:3000');
  });
}

module.exports = { createApp };
