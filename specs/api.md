# Trade Scope — API contract

Status: draft v0.1 (2026-12-22). This is the contract between the backend ([backend.md](backend.md)) and the frontend ([frontend.md](frontend.md)), plus the project's goal, non-goals and repository rules. A change here can break both sides, so update both implementations together.

## 1. Goal

A personal trading journal. Log each day trade as the executions a broker reports, and review the trades with their gross P&L. One user, run locally on `127.0.0.1`. Full-stack TypeScript: an Express API and a React client that share every validation rule through the `shared/` package, served from one origin.

A **trade** is one round trip in one symbol on one day: opened and fully closed by two or more **executions** (fills).

## 2. Non-goals (MVP)

Do not build these. If a task seems to need one, stop and ask.

- Multiple users, accounts or auth
- Editing a trade (delete it and enter it again)
- Open or partial positions
- Fractional shares
- Fees, commissions or net P&L (P&L is gross)
- More than one currency
- Importing from a broker (paste or CSV)
- Charts or analytics endpoints
- Containers or a desktop build

## 3. Domain rules

Defined once in `shared/` as Zod schemas and one `summariseTrade` function. The backend enforces them on every write (backend BI1–BI6). The frontend checks them before sending (frontend FI1). Never re-implement a rule by hand on either side.

### Trade

| Field | Wire type | Rule |
|---|---|---|
| `id` | integer | Server-assigned, positive, never changes |
| `symbol` | string | Trimmed, upper-cased, 1–10 chars, `^[A-Z0-9.\-]+$` |
| `sector` | string | One of the 11 GICS sectors or `Other`, exactly as listed below |
| `date` | string `YYYY-MM-DD` | The trade's calendar date in the user's local time |
| `volume` | integer | > 0, shares traded in the symbol that day |
| `float` | integer | > 0, shares in the float |
| `news` | string \| null | Trimmed, 1–2000 chars when present |
| `newsTime` | string \| null | Instant, see "Time" |
| `executions` | Execution[] | At least 2 |
| `summary` | Summary | Response only, see "Summary" |

### Execution

| Field | Wire type | Rule |
|---|---|---|
| `id` | integer | Server-assigned, positive (response only) |
| `side` | string | `"BUY"` or `"SELL"` |
| `price` | string | Decimal `^\d+(\.\d{1,4})?$` (at most 4 decimal places), value > 0. A string, so it never passes through a float |
| `order` | integer | > 0, shares ordered |
| `filled` | integer | > 0 and ≤ `order`, shares filled |
| `madeAt` | string | Instant, see "Time" |

**Sectors:** `Energy`, `Materials`, `Industrials`, `Consumer Discretionary`, `Consumer Staples`, `Health Care`, `Financials`, `Information Technology`, `Communication Services`, `Utilities`, `Real Estate`, `Other`. `Other` covers anything GICS doesn't classify, such as ETFs and SPACs.

Objects are strict: an unknown field is a validation error. No field is coerced (`"5"` is not a number).

### Trade rules

- At least one BUY and at least one SELL.
- **Closed:** Σ `filled` of BUYs = Σ `filled` of SELLs.
- Long and short trades are both valid: the first execution may be a BUY or a SELL.
- `news` and `newsTime` are both set or both null. A request may leave either out, which means `null`; a response always has both.
- Any number of trades may share a symbol and date: each round trip is its own trade.

### Time

Entered and shown in the browser's local time, stored as UTC.

- The client sends `madeAt` and `newsTime` as ISO 8601 **with the local offset**, e.g. `2025-07-03T14:30:00+01:00`. `Z` is rejected: send `+00:00` when the offset is zero.
- `madeAt`: the date part as sent equals `date`, and the instant is not after the server's now. This checks "on the trade's local day" without the server knowing the user's timezone.
- `newsTime`: the date part as sent is on or before `date`, and the instant is not after the trade's last execution. News from the evening before or pre-market is allowed.
- `madeAt` and `newsTime` must fall within the years 0000 to 9999 in UTC.
- The server stores and returns instants in UTC with `Z` (`2025-07-03T13:30:00.000Z`), and `date` as `YYYY-MM-DD`.
- **Known limit:** viewed from a different timezone, times near midnight can appear on a neighbouring date. Accepted for one user.

### Summary

Every trade in a response carries `summary`, computed when read by the shared `summariseTrade(executions)`. The frontend calls the same function for its live form summary. It is never stored (backend BI8).

| Field | Type | Definition |
|---|---|---|
| `direction` | `"LONG"` \| `"SHORT"` | Side of the earliest execution (by `madeAt`, then input order): BUY → LONG, SELL → SHORT |
| `shares` | integer | Σ `filled` of the opening side |
| `avgEntryPrice` | string | Σ(price × filled) ÷ Σ filled over the opening side, rounded half-up to 4 dp |
| `avgExitPrice` | string | The same over the closing side |
| `grossPnl` | string | Σ(SELL price × filled) − Σ(BUY price × filled). Exact, with as many decimal places as the most precise price (2 to 4), counted as written (`"1.5000"` counts as 4), and a leading `-` when negative. A plain number: no currency symbol |

Arithmetic uses `big.js`, never JS `number` on prices.

Worked example: BUY 100 @ `"1.50"`, SELL 60 @ `"1.80"`, SELL 40 @ `"1.70"` → LONG, 100 shares, entry `"1.5000"`, exit `"1.7600"`, gross P&L `"26.00"`.

## 4. HTTP API

All routes are under `/api`, on the same origin as the frontend, so there is no CORS. Requests and responses are JSON.

**Error body** (every 4xx/5xx, including the router's own): RFC 9457 Problem Details with `Content-Type: application/problem+json`:

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "2 validation errors occurred.",
  "instance": "/api/trades",
  "errors": [{ "pointer": "/executions/1/filled", "message": "Filled can't be more than order" }]
}
```

`errors` appears only on validation failures, with one JSON Pointer per issue. A malformed JSON body is `400` with `detail: "Malformed JSON body"`. An unknown route is `404`. A wrong method on a known route is `405` with an `Allow` header. An unexpected error is `500`, logged with details and returned without them.

- `detail` for validation is `1 validation error occurred.` or `{n} validation errors occurred.`
- An issue with the whole body, such as a missing one, has the pointer `""`.
- `instance` is the request path without its query string.
- A body over 100 kB is `413`.
- `Allow` lists only the documented methods. `HEAD` also works wherever `GET` does.

### POST /api/trades

The body is a trade without `id` or `summary`, with executions without `id`.

- **`201`:** `Location: /api/trades/{id}` and body `{"id": n}`.
- **`400`:** any rule in §3 fails.

### GET /api/trades?page={n}&limit={n}

`page` is an integer ≥ 1 (default 1); `limit` is an integer 1–100 (default 25). Anything else, including an unknown or repeated query parameter, is `400`. Numbers are plain digits (`01` and `1e3` are `400`), and `page` is at most 2^53 − 1, so it can be returned exactly. Each entry in `errors` points at its parameter by name (`/limit`).

```json
{ "trades": [Trade], "totalItems": 0, "totalPages": 0, "currentPage": 1 }
```

- Trades are ordered by `date` descending, then `id` descending, so paging is stable.
- Each trade's executions are ordered by `madeAt` ascending, then `id` ascending.
- `totalPages = ceil(totalItems / limit)`, and `0` when there are no trades.
- A page past the end is `200` with `trades: []`.

### GET /api/trades/{id}

- **`200`:** one trade with its executions and `summary`.
- **`404`:** no such trade.
- **`400`:** `id` is not a positive integer.

### DELETE /api/trades/{id}

- **`204`:** deleted, with its executions.
- **`404`:** no such trade.
- **`400`:** `id` is not a positive integer.

## 5. Repository, CI and release

- **Workspaces:** npm workspaces `shared/`, `backend/` and `frontend/`, named `@trade-scope/*`. One spelling everywhere, including tsconfig paths and scripts.
- **Node:** Node 26, pinned in `.nvmrc` and `engines`, used by CI, so native modules such as `better-sqlite3` are always built for the Node that runs them.
- **Scripts:** each workspace has `lint`, `typecheck`, `test` and `build`. The root runs them with `--workspaces --if-present`, plus `format:check` (Prettier).
- **No `any`:** applies to all three workspaces, including tests, config files and generated components.
  - oxlint runs type-aware from one root config (`oxlint --type-aware`). `typescript/no-explicit-any` and the `no-unsafe-*` rules (`assignment`, `member-access`, `call`, `return`, `argument`) are errors, so an `any` from a library can't spread either.
  - Take untyped values, such as `JSON.parse` and `response.json()`, as `unknown` and narrow them where they enter, normally with a `shared/` schema.
  - If `any` is absolutely necessary, allow it on that one line with a reason: `// eslint-disable-next-line @typescript-eslint/no-explicit-any -- <why>`. The reason says why `unknown` or a real type can't work. Disabling any other rule takes the same form.
  - CI fails on an `eslint-disable` or `oxlint-disable` comment without a `-- <why>`, and unused disables are errors (`--report-unused-disable-directives-severity=error`), so stale ones don't pile up.
  - Root dev dependencies: `typescript` (latest major, 7), `oxlint` and `oxlint-tsgolint`.
- **CI** (`.github/workflows/`):
  - `ci.yml` on pull requests and pushes to `main`: `npm ci`, then lint, the disable-comment reason check, format check, typecheck, test, build, then the bundle budget and the Playwright browser tests in Chromium. When a browser test fails, the run keeps its report.
  - `pr-title.yml`: the PR title must be a Conventional Commit. It is a required check.
  - `release-please.yml` on pushes to `main`: `googleapis/release-please-action@v5`.
- **Versioning:** one version for the whole app and one root `CHANGELOG.md`. `release-please-config.json` has `release-type: node`, `include-component-in-tag: false` and `bump-minor-pre-major: true`, and its package is `"."`. `.release-please-manifest.json` starts at `{".": "0.0.0"}`, so the first release is `v0.1.0`. Workspace `package.json` files have no `version` (one version to keep in sync).
- **Token:** release-please runs with a fine-grained PAT in `RELEASE_PLEASE_TOKEN`, because PRs opened with `GITHUB_TOKEN` don't trigger CI.
- **Merging:** squash only, and the squash message is the PR title.

## 6. Decisions

- **Local time in, UTC stored** (2026-12-21). The date check uses the offset the client sends (§3 "Time").
- **Whole shares, price > 0** (2026-12-21).
- **`side` as `"BUY"`/`"SELL"`** (2026-12-21), in the API, the client and the DB.
- **Gross P&L in scope** (2026-12-21), computed by one shared function and never stored.
- **`volume` and `float` in shares** (2026-12-21).
- **News on or before the trade date** (2026-12-21), not after the last execution.
- **One app version via release-please** (2026-12-21). Checked: `googleapis/release-please-action` v5.0.0 (2026-04-22) is the latest major.
- **First release is v0.1.0** (2026-12-22).
- **Stay on TypeScript** (2026-12-21). Express, Kysely and SQLite for the backend, React and Vite for the frontend. NestJS was considered and dropped.
- **One origin, localhost only** (2026-12-22). In development Vite proxies `/api` to Express; in production Express also serves the built frontend. The backend listens on `127.0.0.1` by default, because there's no auth.
- **Node 26** (2026-12-22). Scheduled to become LTS in October 2026 and supported to April 2029 (nodejs.org release post for v26.0.0). That the promotion happened wasn't checked.
- **Several trades per symbol per day** (2026-12-22): no uniqueness rule.
- **Sector from a fixed list** (2026-12-22): the 11 GICS sectors plus `Other`, so later grouping isn't split by spelling.
- **Price at most 4 decimal places** (2026-12-22): covers sub-penny fills under $1.
- **No currency symbol** (2026-12-22): prices and P&L are plain numbers.
- **E2E in CI on every PR** (2026-12-22).
- **`Z` rejected in requests** (2026-12-22): it normally carries the UTC date, so the date check could pass or fail wrongly.
- **News fields may be left out of a request** (2026-12-22), meaning `null`.
- **No `any` without a stated reason** (2026-12-22), enforced by oxlint and CI.
- **TypeScript 7, linted with oxlint** (2026-12-22). Checked: `typescript-eslint` 8.77.0 requires `typescript` below 6.1.0, so ESLint would need a second, older TypeScript installed. oxlint 1.99.0 with `oxlint-tsgolint` 7.1.2000 ran the same rules on TypeScript 7.1.2 in a scratch project, and accepts the same `eslint-disable` comments.
