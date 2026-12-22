# API specification

Target contract for the rebuilt backend. Lines marked **As-is** say how `legacy/main` (`c46382a`, the pre-rebuild code) differs; see 03-issues.md for details.

## 1. Scope

In scope: create a closed trade with its executions, list trades with pagination, get one trade, delete a trade, and derived gross P&L per trade (D9).

Out of scope for this version: editing a trade, open/partial positions, fees and commissions (P&L is gross), auth (single user, local), imports, analytics endpoints.

## 2. Domain model

A **trade** is one round trip in one symbol on one day, opened and fully closed by two or more **executions** (fills).

### Trade

| Field | Type (wire) | Rules |
|-------|-------------|-------|
| `id` | integer | Server-assigned, positive, immutable |
| `symbol` | string | Trimmed, converted to upper case, 1–10 chars, matches `^[A-Z0-9.\-]+$` (assumed limits) |
| `sector` | string | Trimmed, 1–50 chars (assumed limit) |
| `date` | string `YYYY-MM-DD` | The trade's calendar date in the entering user's local time (D2) |
| `volume` | integer | > 0, shares traded that day (D10) |
| `float` | integer | > 0, shares in the float (D10) |
| `news` | string \| null | Trimmed, 1–500 chars when present |
| `newsTime` | string \| null | Instant; see §2.3 |
| `executions` | Execution[] | See §2.2 |
| `summary` | Summary | Response only, derived; see §2.4 |

As-is: `symbol` and `sector` accept whitespace-only strings and have no max length. `volume` and `float` use `z.coerce`, so `"5"` and `true` are accepted. `date` is stored and returned as `2025-02-01T00:00:00.000Z`, not `2025-02-01`.

### 2.2 Execution

| Field | Type (wire) | Rules |
|-------|-------------|-------|
| `id` | integer | Server-assigned, positive (response only) |
| `side` | string | `"BUY"` or `"SELL"` (D6) |
| `price` | string | Decimal, matches `^\d+(\.\d+)?$`, value > 0. Kept as a string so it never passes through a float |
| `order` | integer | > 0, shares ordered |
| `filled` | integer | > 0, ≤ `order`, shares filled (D3) |
| `madeAt` | string | Instant; see §2.3 |

As-is: `filled` accepts fractions (`z.number().positive()`), `price` accepts `"0"`, and `side` is the integer `0`/`1` from a TS `enum`.

### 2.3 Time model (D2)

- The client sends `madeAt` and `newsTime` as ISO 8601 strings **with the user's local offset**, e.g. `2025-02-03T09:31:05+00:00` or `2025-07-03T14:30:00+01:00`.
- For `madeAt`, the server checks that the **date part of the string as sent** equals `trade.date`. This is how "on the trade's local day" is checked without the server knowing the user's timezone.
- For `newsTime`, the date part as sent must be **on or before** `trade.date`, and the instant must not be after the trade's last execution (D11). This allows news from the previous evening or pre-market.
- The server stores and returns instants in UTC with `Z`, e.g. `2025-07-03T13:30:00.000Z`.
- `trade.date` is stored and returned as `YYYY-MM-DD`.
- Known limit: when someone views a trade in a different timezone from where it was entered, times near midnight can show on a neighbouring date. Accepted.

As-is: `madeAt` is not tied to `date` at all, and `date` is checked against "now" using UTC midnight. A user ahead of UTC (e.g. BST between 00:00 and 01:00) is therefore told "today" is in the future. The client forces `newsTime` onto the trade date.

### 2.4 Summary (derived, D9)

Every trade in a response carries `summary`, computed on read by one pure function in `shared/` (`summariseTrade(executions)`). The client calls the same function for the live form summary. It is never stored, so it can't go stale.

| Field | Type | Definition |
|-------|------|------------|
| `direction` | `"LONG"` \| `"SHORT"` | Side of the earliest execution (by `madeAt`, then input order): BUY → LONG, SELL → SHORT |
| `shares` | integer | Σ `filled` of the opening side (= Σ of the closing side, INV-2) |
| `avgEntryPrice` | string | Σ(price × filled) / Σ filled over the opening side, rounded half-up to 4 dp |
| `avgExitPrice` | string | The same over the closing side |
| `grossPnl` | string | Σ(SELL price × filled) − Σ(BUY price × filled), exact, no rounding. Shown with as many decimal places as the most precise input price, at least 2, with a leading `-` when negative |

All arithmetic is decimal-safe: either a small decimal library (e.g. `big.js`, added to `shared/`) or integer maths on scaled values. Never JS `number` on prices. The 4 dp rounding is an assumption.

Worked example: BUY 100 @ `"1.50"`, SELL 60 @ `"1.80"`, SELL 40 @ `"1.70"` → LONG, 100 shares, entry `"1.5000"`, exit `"1.7600"`, gross P&L `"26.00"`.

## 3. Invariants

These hold for every stored trade. The API refuses any request that would break them.

| ID | Invariant |
|----|-----------|
| INV-1 | A trade has ≥ 2 executions, including ≥ 1 BUY and ≥ 1 SELL |
| INV-2 | The trade is closed: Σ `filled` of BUYs = Σ `filled` of SELLs |
| INV-3 | For every execution: `order`, `filled` are positive integers and `filled ≤ order` |
| INV-4 | For every execution: `price` > 0 |
| INV-5 | Every `madeAt` falls on `trade.date` in the sender's offset (§2.3) and is not after server "now" |
| INV-6 | `news` and `newsTime` are both present or both absent. If present, `newsTime`'s date as sent is on or before `trade.date`, and `newsTime` is not after the last execution (D11) |
| INV-7 | A trade and its executions are created and deleted atomically. No execution exists without its trade (FK enforced) |
| INV-8 | Long and short trades are both valid: the first execution may be a BUY or a SELL |
| INV-9 | Validation rules are defined once in `shared/` and imported by the API and the client |
| INV-10 | `summary` is always computed from the stored executions by the shared `summariseTrade`; the API and client never compute P&L any other way |

As-is: INV-3 (fractions), INV-4, INV-5 and the trimming rules are missing. INV-7's FK is declared but not enforced, because SQLite has `PRAGMA foreign_keys` off by default and the app never turns it on.

## 4. Endpoints

Base path `/api`. JSON in and out. Errors use §5.

### 4.1 `POST /api/trades`

Body: a trade without `id`, with executions without `id`. Unknown fields are rejected (strict objects).

- `201 Created`, `Location: /api/trades/{id}`, body `{ "id": number }`.
- `400` when validation fails (§5).

As-is: `Location` is `{protocol}://{host}/trades/{id}`, which is the wrong path, and no GET-by-id endpoint exists.

### 4.2 `GET /api/trades?page={n}&limit={n}`

| Param | Rule | Default |
|-------|------|---------|
| `page` | integer ≥ 1 | 1 |
| `limit` | integer 1–100 | 25 |

`200` body:

```json
{ "trades": [Trade], "totalItems": 0, "totalPages": 0, "currentPage": 1 }
```

- Order: `date` desc, then `id` desc. Stable across pages.
- Each trade's `executions` are ordered by `madeAt` asc, then `id` asc.
- A `page` past the end returns `200` with `trades: []`.
- `totalPages = ceil(totalItems / limit)`; `0` when there are no trades.
- The trades and the count come from one read transaction.
- Unknown query params are rejected with `400`.

As-is: both params are required. `limit=0` gives `totalPages: null` (Infinity serialised). `page=0` gives a negative offset. There's no upper bound on `limit`. The order has no tie-breaker.

### 4.3 `GET /api/trades/{id}`

`200` with a Trade including executions and `summary`, or `404`. `id` must be a positive integer, otherwise `400`.

As-is: missing.

### 4.4 `DELETE /api/trades/{id}`

`204` on success, `404` if the trade doesn't exist, `400` for a malformed id. One transaction; executions go with it (FK cascade).

### 4.5 Method and route handling

- A known path with an unsupported method returns `405` with an `Allow` header.
- An unknown path returns `404`.

## 5. Errors

Every 4xx/5xx body is RFC 9457 Problem Details with `Content-Type: application/problem+json`.

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "2 validation errors occurred.",
  "instance": "/api/trades",
  "errors": [{ "pointer": "/executions/1/filled", "message": "'filled' must be less than or equal to 'order'" }]
}
```

| Case | Status | Notes |
|------|--------|-------|
| Schema or invariant failure | 400 | `errors[]` with JSON Pointer per issue |
| Malformed JSON body | 400 | `detail: "Malformed JSON body"`, no `errors` |
| Not found | 404 | |
| Method not allowed | 405 | Plus `Allow` header |
| Anything else | 500 | No stack trace or internal message in the body; logged server-side |

As-is: only Zod errors use Problem Details. 404/405/500 use `{ status, message, path }`, malformed JSON returns 500, and the content type is `application/json`.

## 6. Persistence

- SQLite via Kysely. `PRAGMA foreign_keys = ON` on every connection.
- The schema is applied by versioned migrations (Kysely `Migrator`) at startup. Tests use the same migrations on `:memory:`.
- Fresh schema (D8), no compatibility with the old DB file. Migration 001 creates:
  - `trades` (`id`, `symbol`, `sector`, `date` TEXT `YYYY-MM-DD`, `volume`, `float`, `news`, `news_time`)
  - `executions` (`id`, `trade_id` FK `ON DELETE CASCADE`, `side` TEXT `CHECK (side IN ('BUY','SELL'))`, `price` TEXT, `order_qty`, `filled_qty`, `made_at` TEXT UTC ISO)
  - an index on `executions(trade_id)` and one on `trades(date DESC, id DESC)`.
- The column names are a suggestion (snake_case, and avoiding the reserved word `order`). The wire names in §2 don't change; map them in the repository layer, or use Kysely's `CamelCasePlugin`.
- The test data generator (#11) must write the new schema, or go through the API.

As-is: `schema.sql` exists but nothing applies it, and `CREATE INDEX` lacks `IF NOT EXISTS`.

## 7. Configuration

| Var | Rule | Default |
|-----|------|---------|
| `NODE_ENV` | `development` \| `production` \| `test` | `development` |
| `PORT` | integer | `3000` |
| `CORS_ORIGIN` | comma-separated origins | `http://localhost:5173` |
| `DATABASE_CONNECTION_STRING` | non-empty | required (tests: `:memory:`) |

Invalid config fails fast at startup with a readable message. Tests must not need a `.env` file.

## 8. Acceptance tests

HTTP-level tests with Supertest against the real app and an in-memory DB that uses the real migrations. "Valid trade" means: `date` = a past date D, a `"BUY"` 100 @ `"1.50"` at D 09:30:00+00:00 and a `"SELL"` 100 @ `"1.75"` at D 09:45:00+00:00, `order` = `filled`, symbol `AAPL`, sector `Technology`, volume 1000000, float 5000000, no news.

### Create

| ID | Given / When | Then |
|----|--------------|------|
| API-CR-01 | POST valid trade | 201, `Location: /api/trades/{id}`, body `{id}`; GET that location returns the same data with `date` `YYYY-MM-DD` and `madeAt` in UTC `Z` |
| API-CR-02 | Symbol `" aapl "` | Stored as `AAPL` |
| API-CR-03 | `filled: 10.5` | 400, pointer `/executions/0/filled` |
| API-CR-04 | `price: "0"` | 400, pointer `/executions/0/price` |
| API-CR-05 | `price: "1.2.3"` or `price: 1.5` (number) | 400 |
| API-CR-06 | `filled` > `order` | 400, pointer `/executions/i/filled` |
| API-CR-07 | One execution only | 400, pointer `/executions` |
| API-CR-08 | Two BUYs | 400, message about needing BUY and SELL |
| API-CR-09 | BUY 100, SELL 90 | 400, message about the trade not being closed |
| API-CR-10 | SELL first then BUY (short) | 201 (INV-8) |
| API-CR-11 | `madeAt` on D+1 in the sent offset | 400, pointer `/executions/i/madeAt` |
| API-CR-12 | `madeAt` `2025-07-03T00:30:00+01:00` with `date` `2025-07-03` (UTC date is 07-02) | 201; stored `madeAt` is `2025-07-02T23:30:00.000Z` |
| API-CR-13 | `madeAt` after now | 400 |
| API-CR-14 | `date` = today in the sender's offset, sender ahead of UTC, request sent before UTC midnight | 201 (regression for the UTC-midnight bug) |
| API-CR-15 | `news` without `newsTime`, and the reverse | 400 both |
| API-CR-16 | `news: "   "` | 400 |
| API-CR-17 | Whitespace-only `symbol` or `sector` | 400 |
| API-CR-18 | `volume: "5"` or `float: true` | 400 (no coercion) |
| API-CR-19 | Unknown field at trade or execution level | 400 |
| API-CR-20 | Malformed JSON body | 400 Problem Details, not 500 |
| API-CR-21 | DB insert of executions fails after the trade insert | No trade row remains (atomic) |
| API-CR-22 | `side: 0` or `side: "buy"` | 400 (only `"BUY"`/`"SELL"`) |
| API-CR-23 | `newsTime` the evening before D (date as sent = D−1), before the first execution | 201 |
| API-CR-24 | `newsTime` on D but after the last execution | 400, pointer `/newsTime` |
| API-CR-25 | `newsTime` date as sent = D+1 | 400, pointer `/newsTime` |

### List and get

| ID | Given / When | Then |
|----|--------------|------|
| API-LS-01 | No trades; GET `/api/trades` | 200, `trades: []`, `totalItems: 0`, `totalPages: 0`, `currentPage: 1` |
| API-LS-02 | 30 trades; `page=2&limit=25` | 5 trades, `totalPages: 2` |
| API-LS-03 | 3 trades on the same date | Ordered by `id` desc; paging with `limit=1` returns each exactly once |
| API-LS-04 | Executions inserted out of time order | Returned by `madeAt` asc |
| API-LS-05 | `limit=0`, `limit=101`, `page=0`, `page=abc` | 400 each |
| API-LS-06 | `page=99` past the end | 200, `trades: []` |
| API-LS-07 | Unknown query param `foo=1` | 400 |
| API-GT-01 | GET `/api/trades/{existing}` | 200 with executions |
| API-GT-02 | GET `/api/trades/999999` | 404 Problem Details |
| API-GT-03 | GET `/api/trades/abc` | 400 |

### Delete

| ID | Given / When | Then |
|----|--------------|------|
| API-DL-01 | DELETE existing | 204; GET returns 404; no executions with that `tradeId` remain |
| API-DL-02 | DELETE missing | 404 Problem Details |
| API-DL-03 | DELETE `/api/trades/abc` | 400 |

### Cross-cutting

| ID | Given / When | Then |
|----|--------------|------|
| API-X-01 | PUT `/api/trades/1` | 405, `Allow` lists exactly `GET` and `DELETE` |
| API-X-02 | GET `/api/nope` | 404 Problem Details |
| API-X-03 | Handler throws an unexpected error | 500 Problem Details, no stack trace in the body |
| API-X-04 | Any error response | `Content-Type: application/problem+json` |
| API-X-05 | Insert an execution with a non-existent `tradeId` directly via the DB layer | Fails (FK enforced) |
| API-X-06 | Run the test suite with no `.env` file | Suite passes |
| API-X-07 | Request from an origin not in `CORS_ORIGIN` | No `Access-Control-Allow-Origin` for it |

### Summary in responses

| ID | Given / When | Then |
|----|--------------|------|
| API-PL-01 | GET the valid trade | `summary` = LONG, 100 shares, entry `"1.5000"`, exit `"1.7500"`, gross P&L `"25.00"` |
| API-PL-02 | GET a short trade: SELL 100 @ `"2.00"`, BUY 100 @ `"1.80"` | SHORT, gross P&L `"20.00"` |
| API-PL-03 | GET a losing long trade: BUY 100 @ `"1.75"`, SELL 100 @ `"1.50"` | gross P&L `"-25.00"` |
| API-PL-04 | Every trade in the list response | Has `summary`, equal to `summariseTrade(trade.executions)` |

### Shared unit tests

| ID | Then |
|----|------|
| SH-01 | One table-driven test per invariant INV-1…INV-6 runs against the shared schema directly. The API and client tests reuse these fixtures |
| SH-02 | `summariseTrade`: the §2.4 worked example; prices `"0.1"` × 3 and `"0.2"` × 3 give exact results with no float error; the 4 dp half-up rounding of averages; a direction tie (same `madeAt`) uses input order |
