# Service usage dashboard

After cloning, run this command in the repository with Node.js 18 or newer:

```sh
npm start
```

It installs dependencies and starts the server. Open [the dashboard](http://localhost:3000).
Run `npm test` to verify the cleaning rules and API.

## Morning review

- **Error rate** helps prioritize reliability investigations. For each service, divide total errors by total requests across rows with valid values for both fields. The request count shows the denominator. A zero denominator makes the rate unavailable.
- **Peak daily p95** points to a service and date for a latency investigation. It shows the highest recorded daily p95 in the selected window and the date it occurred.
- **Rising error rates** flags a service when its weighted error rate rises at least 0.25 percentage points in the final three days of the selected range compared with the preceding three. Both periods need eligible traffic.

The default view covers the seven calendar days ending on the last date in the dataset. Use the service and date filters to review an earlier period. Valid filters with no matches show an empty state.

## API

| Endpoint | Response |
| --- | --- |
| `GET /api/services` | The cleaned service names. |
| `GET /api/summary` | The reporting window, service metrics, worsening-service flags, and scoped `data_quality.count` and `data_quality.issues`. Accepts an optional `service` and an optional pair of inclusive `from` and `to` dates in `YYYY-MM-DD` format. |

## Data handling

The cleaner trims and lowercases service names, applies the documented correction, keeps the first row per date and service, then validates numeric fields. It records each normalization, correction, duplicate removal, and invalid value. Invalid numeric fields are null, so the associated metrics can exclude them while other metrics still use the row.

The checked-in dataset has two missing p95 values, for `media-resize` on October 5 and `auth-api` on October 15, 2026. Both appear in Data quality when the selected dates include them. Test fixtures cover the previously documented service casing, October 19 mislabel, duplicate, and negative search cost. The October 19 relabel is an inference based on request volume and p95.
