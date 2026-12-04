
# AGENTS.md

## Project

Ops dashboard: small Express API + single static page (public/index.html)
over data/service-usage.json (30 days, 8 services). Reader is an ops lead
with 10 minutes each morning.

## Constraints

- Node 18+, Express is the only runtime dependency. No other dependency
  without my approval. No dev dependencies (use `node --test`).
- One command after cloning: `npm start`, which installs dependencies and serves on port 3000.
- Frontend is plain HTML/CSS/vanilla JS in public/. No framework, no bundler.
- No secrets, no employer code, no runtime network calls (no CDN scripts).
- Don't add features beyond what I ask. Ask before expanding scope.

## Data handling rules

- Cleaning lives in cleaning.js (pure functions, no Express) and is tested.
- Never drop or alter rows silently. Every change is recorded in an issues
  list returned by the API as `data_quality` and shown on the page.
- Order: normalize service names (trim/lowercase) -> documented corrections
  -> dedupe on (date, service) -> validate numeric fields.
- Invalid numerics (negative, null) become null and are excluded from the
  metrics that use them. Never replace with 0 or abs().
- Error rate = sum(errors)/sum(requests), never an average of daily rates.
  Guard requests == 0.
- Empty filter results return an empty state, not an error.

## Tests

- `npm test` runs `node --test`. One test per data issue handled.

## Workflow

- Propose a plan before writing code. Small commits. Show diffs.
