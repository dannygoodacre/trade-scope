# Trade Scope

A personal day-trading journal. Log each trade as the executions your broker reports, then review your trades with their profit and loss. It's built for one user and runs on your own machine.

It's full-stack TypeScript: an Express API on SQLite and a React client, which share every validation rule through one package.

## Status

In development, not yet usable.

| Component | State |
|---|---|
| Shared: validation rules (B1) | Done |
| Shared: trade summary and P&L (B1) | Done |
| Backend: database and migrations (B2) | Done |
| Backend: trade repository (B2) | Done |
| Backend: HTTP API (B3) | Done |
| Backend: config, shutdown and serving the client (B4) | Not started |
| Frontend: app shell and API client (F1) | Done |
| Frontend: trade list (F2) | In progress |
| Frontend: new trade form (F3) | Not started |
| Frontend: end-to-end and accessibility tests (F4) | Not started |

The codes are the milestones in the specs, and the [open issues](https://github.com/dannygoodacre/trade-scope/issues) are grouped by them.

## Repository layout

```
specs/      the specs: api.md (shared contract), backend.md, frontend.md
shared/     validation rules and types used by both sides
backend/    Express API and SQLite database
frontend/   React client, built with Vite
CLAUDE.md   instructions for coding agents working in this repo
```

## Development

You need the Node version in `.nvmrc`. Install everything from the repository root:

```sh
npm ci
```

Run each side in its own terminal:

```sh
DATABASE_PATH=trade-scope.db npm run dev -w backend    # http://127.0.0.1:3000
npm run dev -w frontend   # http://localhost:5173
```

`DATABASE_PATH` is required: it's the SQLite file, created and migrated at startup. A relative path is resolved from `backend/`.

The frontend's dev server passes `/api` requests to the backend. The API creates a trade (`POST /api/trades`), lists them a page at a time (`GET /api/trades`), and gets or deletes one by id (`GET` and `DELETE /api/trades/{id}`).

These run across every workspace from the root, and CI runs them on every pull request:

| Command | What it does |
|---|---|
| `npm run lint` | Lints with oxlint, using type information |
| `npm run format:check` | Checks formatting with Prettier; `npm run format` fixes it |
| `npm run typecheck` | Type-checks with TypeScript |
| `npm test` | Runs the tests with Vitest |
| `npm run build` | Builds for production |

After a build, `npm run size -w frontend` checks that the JavaScript and CSS the first page loads are within their size budget. CI runs it too.

The browser tests run in Chromium, against the real backend with an empty in-memory database:

```sh
npx -w frontend playwright install chromium --only-shell   # once, and after a Playwright update
npm run e2e -w frontend
npx -w frontend playwright show-report   # every step, with the page as it was
```

They need ports 3000 and 5173, so stop the dev servers first. They refuse to run against a server that's already up, because they delete every trade. When they fail in CI, the report is attached to the run.

`shared/` is read from source in development and tests, so you never need to build it first.

## Contributing

The specs are the source of truth, so read those first. [CLAUDE.md](CLAUDE.md) has the conventions. PR titles must be [Conventional Commits](https://www.conventionalcommits.org), such as `fix(backend): reject open trades`.

## Licence

[AGPL-3.0](LICENSE)
