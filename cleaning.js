'use strict';

const numericFields = ['requests', 'errors', 'p95_ms', 'cost_usd'];

function cleanRows(sourceRows) {
  const issues = [];
  const rowsByDateAndService = new Map();

  for (const [index, source] of sourceRows.entries()) {
    const row = { ...source };
    const rowNumber = index + 1;

    function recordChange(type, field, value) {
      issues.push({
        type,
        row: rowNumber,
        date: row.date,
        service: field === 'service' ? value : row.service,
        field,
        before: row[field],
        after: value,
      });
      row[field] = value;
    }

    const normalizedService = row.service.trim().toLowerCase();
    if (row.service !== normalizedService) {
      recordChange('service_normalized', 'service', normalizedService);
    }

    // The README identifies this inferred correction by date, volume, and p95.
    if (row.date === '2026-10-19' && row.service === 'payments-api' &&
        row.requests === 588035 && row.p95_ms === 46) {
      recordChange('service_corrected', 'service', 'web-gateway');
    }

    const key = JSON.stringify([row.date, row.service]);
    const kept = rowsByDateAndService.get(key);
    if (kept) {
      issues.push({
        type: 'duplicate_removed',
        row: rowNumber,
        date: row.date,
        service: row.service,
        keptRow: kept.rowNumber,
      });
      continue;
    }
    rowsByDateAndService.set(key, { row, rowNumber });

    for (const field of numericFields) {
      const value = row[field];
      if (!Number.isFinite(value) || value < 0) {
        recordChange('invalid_numeric', field, null);
      }
    }
  }

  return {
    rows: Array.from(rowsByDateAndService.values(), ({ row }) => row),
    issues,
  };
}

module.exports = { cleanRows };
