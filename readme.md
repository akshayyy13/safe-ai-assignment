
## Run

`npm install && npm start` then open http://localhost:3000
Tests: `npm test`

## Data issues found and how I handled them

| Issue                                                                                                                                  | Rows | Handling                                    | Why                                             |
| -------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------- | ----------------------------------------------- |
| Service name casing (`Payments-API`)                                                                                                 | 1    |                                             |                                                 |
| Row mislabeled as `Payments-API`on 2026-10-19 (volume/p95 match web-gateway; payments-api already had that date, web-gateway didn't) | 1    | Relabeled to web-gateway, logged            | Inferred from fingerprint, not certain          |
| Exact duplicate row (lines 91/92)                                                                                                      | 1    | Kept first, dropped second                  | Double-counts requests/cost                     |
| Negative cost_usd (search, 2026-10-09: -130.28)                                                                                        | 1    | Set to null, excluded from cost metrics     | Could be a refund or a sign error; not guessing |
| Null p95_ms (media-resize, 2026-10-05)                                                                                                 | 1    | Left null, excluded from latency aggregates | 0 would drag the average down                   |

All changes are returned in `/api/summary` under `data_quality` and shown on the page.

## Where I stopped

...

## One thing I'd change

...
