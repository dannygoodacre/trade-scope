# Issues: backend, frontend, tooling

State of `legacy/main` at `c46382a` (the pre-rebuild code, also tagged `legacy-v0.2.0`). Each item says how it was found, and gives the spec rule or test that stops it coming back in the rebuild.

- **Ran**: reproduced by running a command (output summarised).
- **Read**: found by reading the code. High confidence but not executed, because the backend wouldn't start (V3).

Severity: **High** = wrong or lost data, or the app/CI can't run. **Med** = wrong behaviour users will hit. **Low** = quality, cleanup.

## How to use this in the rebuild

The rebuild starts from scratch, so these are not patches to apply. Each one is a **trap the new code must not fall into**, and the last column names the test that proves it. Step 7 of the build order in README.md is done when every row's test exists and passes.

## Tooling and project

| ID | Sev | Found | Issue | Guard in rebuild |
|----|-----|-------|-------|------------------|
| V1 | High | Ran | Frontend type-check fails: `shared/src/enums.ts` uses a TS `enum`, which `erasableSyntaxOnly` forbids (TS1294). There's no `typecheck` script, so nobody saw it | D6: `export const SIDES = ["BUY", "SELL"] as const` and `z.enum(SIDES)`, no TS `enum`; CI runs `tsc --noEmit` in every workspace |
| V2 | High | Ran | 2 of 3 backend test files fail without a `.env`: `config.ts` calls `process.exit(1)` because `vitest.config.ts` only sets `DATABASE_CONNECTION_STRING`. CI would fail | API §7 defaults; API-X-06 |
| V3 | High | Ran | The backend won't start on Node 26.13.1: the `better-sqlite3` native binary was built for ABI 127 (Node 22). There's no `.nvmrc` and no `engines` field | Pin Node in `.nvmrc` and `engines`; CI uses the same version. Optionally evaluate built-in `node:sqlite` to drop the native dependency (I haven't checked its stability or Kysely dialect support) |
| V4 | Med | Ran | The production build is one 815 kB JS chunk (251 kB gzip) | Route-level `lazy()`; MUI removed (D13). Spike page: 172 kB gzip including React, Zod and big.js |
| V5 | Med | Read | Root scripts `dev:frontend` and `dev:backend` target `@trade-tracker/*`, which doesn't exist; the packages are `@trade-scope/*`. tsconfig `paths` and two imports in `useNewTrade` also use `@trade-tracker` | One name, `@trade-scope`; CI runs every root script once |
| V6 | Med | Read | No CI at all (`.github/` absent). Packages have no `test`, `lint` or `typecheck` scripts | 05-release-plan.md §4 |
| V7 | Low | Ran (grep) | Undeclared deps: backend imports `zod` and `dotenv` but doesn't list them (they work through hoisting). Unused deps: `debug` (backend); `@mui/x-data-grid`, `sass-embedded`, `stylelint*` (frontend, no imports and no `.scss` files) | Each package declares what it imports; add `knip` or `depcheck` to CI (optional) |
| V8 | Low | Read | `frontend/README.md` is the Vite template | Replace with a root README: setup, scripts, env |
| V9 | Low | Read | `kysely-codegen` is installed but `db.d.ts` is maintained by hand | Generate types from migrations in a script, or drop codegen |

## Backend

| ID | Sev | Found | Issue | Guard in rebuild |
|----|-----|-------|-------|------------------|
| B1 | High | Read | Nothing applies `schema.sql`; a fresh DB has no tables. `CREATE INDEX` lacks `IF NOT EXISTS`, so re-running fails | API §6 migrations at startup |
| B2 | High | Read | `PRAGMA foreign_keys` is never enabled, so the FK and `ON DELETE CASCADE` are not enforced (SQLite default is off) | API §6; API-X-05, API-DL-01 |
| B3 | Med | Read | Validation gaps against the decided rules: fractional `filled`, price `"0"`, whitespace-only symbol/sector/news, `z.coerce` accepts `"5"` and `true`, no max lengths, `madeAt` not tied to the trade date and may be in the future | INV-3…INV-6; API-CR-03…05, 11, 13, 16–18 |
| B4 | Med | Read | The future-date check compares UTC midnight of `date` with now, so users ahead of UTC can't log "today" just after local midnight | API §2.3; API-CR-14 |
| B5 | Med | Read | `date` is stored and returned as a datetime (`…T00:00:00.000Z`) though the contract type is a date | API §2, §6 (`date` column holds `YYYY-MM-DD`); API-CR-01 |
| B6 | Med | Read | Malformed JSON returns 500: the error handler ignores body-parser's `status: 400` | API §5; API-CR-20 |
| B7 | Med | Read | `limit=0` gives `totalPages: null` (Infinity), `page=0` gives a negative offset, `limit` is unbounded, and both params are required | API §4.2; API-LS-05 |
| B8 | Med | Read | Order by `date` only, so trades on the same date can repeat or vanish across pages | API §4.2; API-LS-03 |
| B9 | Med | Read | `Location` header points at `/trades/{id}`; there's no GET-by-id endpoint | API §4.1, §4.3; API-CR-01, API-GT-* |
| B10 | Med | Read | Error bodies are inconsistent: only Zod errors are Problem Details; 404/405/500 use another shape; content type is `application/json` | API §5; API-X-02…04 |
| B11 | Low | Read | Delete checks existence outside the transaction, then deletes executions by hand (redundant once the FK works) | API §4.4 |
| B12 | Low | Read | List and count run as two separate reads | API §4.2 |
| B13 | Low | Read | The `deleteTrade` NotFound test passes even if nothing throws (try/catch with no `expect.assertions` or `rejects`). There are no tests for `getTrades`, the count, the controllers, the middleware or HTTP | Every API-* test is HTTP-level; use `await expect(…).rejects` |
| B14 | Low | Read | Shutdown closes the HTTP server but not the DB | Close Kysely on SIGINT/SIGTERM |

## Frontend

| ID | Sev | Found | Issue | Guard in rebuild |
|----|-----|-------|-------|------------------|
| F1 | High | Read | `madeAt = trade.date + utcIso.slice(10)` puts the local date in front of a UTC time. Near midnight this stores the wrong day: 00:30 BST becomes 00:30 the next day, and 19:15 New York becomes 19:15 the previous day | Client §3 "Building times"; CL-NT-10, CL-NT-11 |
| F2 | Med | Read | `<Box onClick={handleInteract}>` wraps the whole form, so any click clears every validation error and the toast. Errors disappear as soon as the user clicks into the field to fix it | CL-NT-04, CL-NT-05 |
| F3 | Med | Read | Client validation is hand-written and partial (sector, volume, float, news time). `filled ≤ order`, BUY+SELL, closed, price > 0 and a missing time are only caught by the server | INV-9, CL-INV-1; CL-NT-03, 06, 07 |
| F4 | Med | Read | Server validation errors show as raw pointers (`executions/0/madeAt`) in a toast | CL-NT-13, CL-NT-14 |
| F5 | Med | Read | An empty execution time sends a date-only `madeAt` (`''.slice(10)`) | Shared schema on the client; CL-NT-03 |
| F6 | Med | Read | The list ignores `isError` and shows "No Trades Found" when the API is down | CL-LS-02 |
| F7 | Med | Read | No delete UI, though the API and `del()` exist | CL-LS-07…09 |
| F8 | Med | Read | Navigation uses `href`: a full page reload on every click, and the query cache is lost | Client §1; E2E-01 |
| F9 | Low | Read | `SideToggleButton` keeps its own state and ignores `execution.side`. It works only because rows always start as BUY | CL-NT-18 |
| F10 | Low | Read | Price goes through `parseFloat` and back: `1.50` → `"1.5"`, and float artefacts are possible | CL-NT-09, CL-LS-06 |
| F11 | Low | Read | `initialTradeState.date` is computed at module load, so it's stale after midnight. A cleared DatePicker shows today while the state is `''` | CL-NT-01, CL-NT-17 |
| F12 | Low | Read | The empty-row `colSpan` is 5 of 6. A light `#e0e0e0` border is hard-coded on the dark theme. `NewTrade` adds the page container twice (double padding). Home has no top bar | 04 layout |
| F13 | Low | Read | `new QueryClient()` runs inside `App`'s render. `LocalizationProvider` is created per picker | Client §4 |
| F14 | Low | Read | `API_URL` isn't validated (`undefined/api/trades`). `credentials: 'include'` is used with no auth. 404 bodies have no `title`, so errors read "API Error 404" | Client §4; API §5 |
| F15 | Low | Read | Accessibility: execution inputs have no labels, the side toggle has no pressed state, and rows have `role="checkbox"` with `tabIndex=-1` | CL-NT-20 |
| F16 | Low | Read | The only frontend test is `useNewTrade` | Client §6 |

## Not code, but noted

- The `4-recharts` branch has unmerged work (P&L endpoint, test data generator, Recharts page). Read its P&L code before building API §2.4; the spec, not that branch, defines the rules. The test data generator must be updated for the fresh schema (D8).

## Still to verify

Once V3 is fixed (rebuild `better-sqlite3` or use the pinned Node), run these probes against the current backend to turn the "Read" rows B3, B6, B7 and B9 into "Ran". Optional: the rebuild's tests cover them anyway.

```sh
U=http://localhost:3000/api/trades
curl -s -X POST $U -H 'Content-Type: application/json' -d '{bad' -w ' %{http_code}\n'   # B6: expect 500 today
curl -s "$U?page=1&limit=0"                                                         # B7: totalPages null
curl -s "$U?page=0&limit=5" -w ' %{http_code}\n'                                    # B7
curl -s -i -X POST $U -H 'Content-Type: application/json' -d '{"date":"2025-02-03","float":5,"sector":"Tech","symbol":"AAPL","volume":5,"executions":[{"filled":10,"madeAt":"2025-02-03T14:30:00Z","order":10,"price":"0","side":0},{"filled":10,"madeAt":"2030-01-01T00:00:00Z","order":10,"price":"1.2","side":1}]}' | grep -iE '^HTTP|location'   # B3 (price 0, future madeAt accepted) and B9 (wrong Location)
```
