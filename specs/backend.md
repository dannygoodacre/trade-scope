# Trade Scope — Backend spec

Status: draft v0.1 (2026-12-22). Scope: the Express API in `backend/` and the `shared/` package. Read [api.md](api.md) first: it is the contract this backend implements, and its goal and non-goals apply here.

## 1. Decisions

| Decision | Reason |
|---|---|
| Express 5 | Small, already known; four routes need no framework beyond it |
| SQLite via Kysely + `better-sqlite3` | One file, transactional, typed queries without an ORM |
| Migrations with Kysely's `Migrator` at startup | Same schema in tests and production; no migration tool to install |
| `PRAGMA foreign_keys = ON` on every connection | SQLite has it off by default, so `ON DELETE CASCADE` would silently not run (BI7) |
| Validation with the Zod schemas from `shared/` | One definition of every rule for both sides (api.md §3) |
| `big.js` for prices, in `shared/` | Exact decimal maths for the summary (BI8) |
| Problem Details for every error | One error shape the frontend can map to fields (BI10) |
| Env files loaded by Node's `--env-file-if-exists`, no `dotenv` | Built into Node; one dependency fewer |
| In production, Express serves `frontend/dist` with an `index.html` fallback for non-`/api` GETs | One process and one origin, so no CORS (api.md §6) |
| Listen on `127.0.0.1` by default | There's no auth; reaching the port means full access |
| Vitest + Supertest | Tests run the real app over HTTP |

**Allowed dependencies.**
- Runtime: `express`, `kysely`, `better-sqlite3`, `zod`, `big.js`.
- Dev: `typescript`, `tsx`, `vitest`, `supertest`, `@types/express`, `@types/better-sqlite3`, `@types/supertest`, `@types/node`.
- Ask before adding any other.

**Conventions.**
- Run npm commands from `backend/` (or the root with `-w @trade-scope/backend`).
- Before calling a task done: `npm run lint`, `npm run typecheck` and `npm test` pass.
- Tests use a real SQLite `:memory:` database built by the real migrations. Don't mock the database.
- API tests use Supertest against the real app. Every `BAT` is an HTTP-level test.
- Tests need no `.env` file: config has defaults for everything but the DB path, and the test setup sets that.
- `shared/` has its own unit tests for every rule in api.md §3 and for `summariseTrade`, and the API tests reuse its fixtures.

## 2. Data model

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE trades (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol    TEXT    NOT NULL,
  sector    TEXT    NOT NULL CHECK (sector IN ('Energy', 'Materials', 'Industrials',
                    'Consumer Discretionary', 'Consumer Staples', 'Health Care', 'Financials',
                    'Information Technology', 'Communication Services', 'Utilities', 'Real Estate', 'Other')),
  date      TEXT    NOT NULL,            -- YYYY-MM-DD, the user's local date
  volume    INTEGER NOT NULL CHECK (volume > 0),
  float     INTEGER NOT NULL CHECK (float > 0),
  news      TEXT,
  news_time TEXT,                        -- UTC ISO 8601
  CHECK ((news IS NULL) = (news_time IS NULL))
) STRICT;
CREATE INDEX trades_date_id ON trades (date DESC, id DESC);

CREATE TABLE executions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  trade_id   INTEGER NOT NULL REFERENCES trades (id) ON DELETE CASCADE,
  side       TEXT    NOT NULL CHECK (side IN ('BUY', 'SELL')),
  price      TEXT    NOT NULL,           -- decimal string, never a float
  order_qty  INTEGER NOT NULL CHECK (order_qty > 0),
  filled_qty INTEGER NOT NULL CHECK (filled_qty > 0 AND filled_qty <= order_qty),
  made_at    TEXT    NOT NULL            -- UTC ISO 8601
) STRICT;
CREATE INDEX executions_trade_id ON executions (trade_id);
```

The wire names in api.md map to these columns in the repository layer (Kysely `CamelCasePlugin`, plus `order_qty`/`filled_qty` → `order`/`filled`). `order` is a reserved word in SQL, which is why the columns differ.

## 3. Invariants

Each one needs at least one test, which cites the invariant's ID. IDs are stable: never renumber or reuse one.

Before changing validation or storage, ask: *could a trade that breaks this be stored, and what would its summary show?*

- **BI1.** Every stored trade has at least 2 executions, including at least one BUY and at least one SELL. The first may be either side (long and short trades).
- **BI2.** Every stored trade is closed: Σ `filled` of BUYs = Σ `filled` of SELLs.
- **BI3.** Every execution has positive integer `order` and `filled`, with `filled ≤ order`, and a decimal `price` > 0 with at most 4 decimal places.
- **BI4.** Every execution's `madeAt` fell on the trade's `date` in the offset the client sent, and was not after the server's now when written.
- **BI5.** `news` and `newsTime` are both set or both null. When set, `newsTime`'s date as sent was on or before `date`, and `newsTime` is not after the trade's last execution.
- **BI6.** Stored text is trimmed. `symbol` is upper-case. `sector` is one of api.md's sectors, spelled exactly as listed. Nothing stored came from a coerced value.
- **BI7.** A trade and its executions are created and deleted in one transaction. No execution exists without its trade: the foreign key is enforced.
- **BI8.** `summary` is computed from the stored executions by the shared `summariseTrade` on every read, and is never stored.
- **BI9.** Lists are ordered by `date` descending, then `id` descending, and each trade's executions by `madeAt`, then `id`. A list and its count come from one read transaction.
- **BI10.** Every 4xx/5xx body is Problem Details with `Content-Type: application/problem+json`. A `500` never contains a stack trace or an internal message.

## 4. Write path

**POST /api/trades**

1. Parse JSON. If it fails, return `400 Malformed JSON body`.
2. Validate with the shared schema: every rule in api.md §3, and BI1–BI6. Any failure returns `400` with one `errors[]` entry per issue.
3. In one transaction: insert the trade, then insert its executions.
4. Commit and return `201` with `Location`.

**DELETE /api/trades/{id}** deletes the trade row in one transaction; the cascade removes its executions. If no row was deleted, return `404`.

## 5. Configuration

| Var | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `production` or `test` |
| `HOST` | `127.0.0.1` | Listen address. Set `0.0.0.0` only deliberately: there's no auth |
| `PORT` | `3000` | Integer |
| `DATABASE_PATH` | none (required) | SQLite file path; tests use `:memory:` |

**Validation.** Config is parsed with Zod at startup. If anything is invalid, the backend exits non-zero with one message naming every bad variable. An empty value counts as unset.

**Logging.** Unexpected errors are logged with their stack to stderr. Request bodies are never logged.

**Shutdown.** On SIGINT or SIGTERM: stop accepting connections, wait for in-flight requests, close the database, exit `0`.

## 6. Project layout

```
shared/src/schemas.ts           Zod schemas for every rule in api.md §3
shared/src/summary.ts           summariseTrade (big.js)
shared/src/types.ts             Types inferred from the schemas
shared/test/fixtures.ts         A valid trade for every workspace's tests, never built
backend/src/server.ts           Config, startup, graceful shutdown
backend/src/app.ts              Express app: routes, JSON parsing, error handler, static frontend in production
backend/src/errors.ts           Problem Details, request validation and 405 handling
backend/src/config.ts           Config schema and defaults
backend/src/db/                 Kysely instance, migrations, repository functions
backend/src/routes/trades.ts    Handlers for the four routes
backend/test/                   Supertest acceptance tests (BAT*)
```

No service layer and no interfaces unless a test needs one: the handlers call the repository directly.

## 7. Milestones

Each milestone ends with every acceptance test for it passing.

- [ ] **B1: Scaffold.** Workspaces, Node pin, scripts, CI, PR-title check and release-please (api.md §5). The `shared/` schemas and `summariseTrade` with their unit tests. Covers BAT16 and BAT17.
- [ ] **B2: Store.** Migrations, repository functions, transactions and FK enforcement. Repository-level tests for BI7 and BI9, against the real migrations.
- [ ] **B3: API.** The four routes, validation and the error format. Covers BI1–BI6, BI8, BI10, BAT1–BAT15 and BAT21.
- [ ] **B4: Operable.** Config validation, graceful shutdown, serving the built frontend, and a root README covering setup, scripts and env. Covers BAT18–BAT20.

## 8. Acceptance tests

Given / When / Then, over HTTP against the real app. Each becomes at least one test, which cites the test's ID. IDs are stable: never renumber or reuse one, and give a new test the next free number.

"A valid trade" means: `date` D in the past; BUY 100 @ `"1.50"` at D 09:30:00+00:00; SELL 100 @ `"1.75"` at D 09:45:00+00:00; `order` = `filled`; symbol `AAPL`; sector `Information Technology`; volume 1000000; float 5000000; no news.

- **BAT1. Create:** given an empty DB, when a client POSTs a valid trade, then the response is `201` with `Location: /api/trades/{id}`, and GET on that location returns the same data with `date` as `YYYY-MM-DD` and `madeAt` in UTC with `Z`.
- **BAT2. Normalised text:** when a client POSTs symbol `" aapl "`, then it is stored as `AAPL`. Whitespace-only `symbol` or `news` is `400`. A `news` of 2001 characters is `400`; 2000 is accepted. A `sector` of `"Technology"` or `"information technology"` is `400`; `"Information Technology"` and `"Other"` are accepted.
- **BAT3. Quantities and price:**
    - `filled: 10.5` is `400` with pointer `/executions/0/filled`.
    - `filled` greater than `order` is `400` on that execution's `filled`.
    - `price: "0"`, `"1.2.3"`, `"1.23456"` (5 decimal places) or the number `1.5` is `400` on that execution's `price`. `"0.4512"` is accepted.
    - `volume: "5"` or `float: true` is `400` (no coercion).
- **BAT4. Sides:**
    - One execution only is `400` on `/executions`.
    - Two BUYs and no SELL is `400`.
    - `side: 0` or `"buy"` is `400`.
- **BAT5. Closed:** given BUY 100 and SELL 90, the response is `400`, with a message saying the trade isn't closed.
- **BAT6. Short trade:** given SELL first, then BUY, the response is `201` and `summary.direction` is `SHORT`.
- **BAT7. Execution time:**
    - `madeAt` on D+1 in the offset sent is `400` on that execution's `madeAt`.
    - `madeAt` after now is `400`.
    - `madeAt` `2025-07-03T00:30:00+01:00` with `date` `2025-07-03` is `201`, and is stored as `2025-07-02T23:30:00.000Z`.
    - `date` = today in an offset ahead of UTC, sent before UTC midnight, is `201`.
- **BAT8. News:**
    - `news` without `newsTime`, or the reverse, is `400`.
    - `newsTime` on the evening before D, before the first execution, is `201`.
    - `newsTime` on D but after the last execution is `400` on `/newsTime`.
    - `newsTime` dated D+1 is `400` on `/newsTime`.
- **BAT9. Strict and malformed:** an unknown field at trade or execution level is `400`. A malformed JSON body is `400` Problem Details, not `500`.
- **BAT10. Atomic create:** given executions that fail to insert after the trade insert, no trade row remains.
- **BAT11. List:**
    - Given no trades, GET `/api/trades` is `200` with `trades: []`, `totalItems: 0`, `totalPages: 0`, `currentPage: 1`.
    - Given 30 trades, `page=2&limit=25` returns 5 and `totalPages: 2`.
    - Given 3 trades on one date, paging with `limit=1` returns each exactly once, by `id` descending.
    - Given executions inserted out of time order, they are returned by `madeAt`.
    - `page=99` is `200` with `trades: []`.
- **BAT12. List parameters:** `limit=0`, `limit=101`, `page=0`, `page=abc` and an unknown parameter `foo=1` are each `400`.
- **BAT13. Get and delete:**
    - GET an existing id is `200` with executions and `summary`; GET `999999` is `404`; GET `abc` is `400`.
    - DELETE an existing id is `204`, then GET is `404` and no execution with that trade id remains. DELETE a missing id is `404`; DELETE `abc` is `400`.
- **BAT14. Summary:**
    - The valid trade has `summary` LONG, 100 shares, entry `"1.5000"`, exit `"1.7500"`, gross P&L `"25.00"`.
    - SELL 100 @ `"2.00"`, BUY 100 @ `"1.80"` is SHORT with `"20.00"`.
    - BUY 100 @ `"1.75"`, SELL 100 @ `"1.50"` gives `"-25.00"`.
    - Every trade in a list response has `summary` equal to `summariseTrade(trade.executions)`.
- **BAT15. Errors:** PUT `/api/trades/1` is `405` with `Allow` listing exactly `GET` and `DELETE`. GET `/api/nope` is `404`. A handler that throws gives `500` with no stack trace. Every error response is `application/problem+json`. No response carries an `Access-Control-Allow-Origin` header.
- **BAT16. Shared rules:** the worked example in api.md §3 gives exactly its stated summary. Prices `"0.1"` × 3 and `"0.2"` × 3 give exact results. Averages round half-up at 4 dp. Executions with the same `madeAt` take their direction from input order.
- **BAT17. Clean checkout:** on a fresh clone with the pinned Node, `npm ci` then the root `lint`, `typecheck`, `test` and `build` pass with no `.env` file. Every root script runs.
- **BAT18. Config:** given `PORT=abc`, `HOST=not an address`, no `DATABASE_PATH` or `NODE_ENV=staging`, the backend refuses to start with one message naming each bad variable. Given only `DATABASE_PATH`, every other value is its default. An execution inserted directly with a non-existent `trade_id` fails (FK on).
- **BAT19. Serving:** with `NODE_ENV=production` and a built frontend, GET `/` and GET `/trades/new` return the frontend's `index.html`, GET of a built asset returns it, and GET `/api/nope` is still `404` Problem Details.
- **BAT20. Listen address:** with no `HOST` set, the backend accepts connections on `127.0.0.1` and refuses them on the machine's other addresses.
- **BAT21. Same day:** two valid trades in `AAPL` on the same date are both `201`, and both are listed.

## 9. Decisions log

None open.

- **Schema naming** (2026-12-22): snake_case columns, and `side` as text with a `CHECK`.
- **`STRICT` tables** (2026-12-22): without it, SQLite would store `1.5` or `'abc'` in an integer column if a write skipped validation.
- **No service layer** (2026-12-22): handlers call the repository directly. Add one only when logic needs sharing.
- **Keep `better-sqlite3`, not `node:sqlite`** (2026-12-22). Checked: Node's docs still mark `node:sqlite` experimental, and Kysely has no official dialect for it, only third-party packages. Revisit when either changes.
