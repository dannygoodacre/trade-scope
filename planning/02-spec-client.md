# Client specification

Target behaviour for the rebuilt frontend. Lines marked **As-is** say how `legacy/main` (`c46382a`, the pre-rebuild code) differs. Look and layout are in 04-ui-ux-plan.md; this file covers behaviour only.

## 1. Routes

| Path | Screen |
|------|--------|
| `/` | Redirect to `/trades` (D12) |
| `/trades?page={n}&limit={n}` | Trade list |
| `/trades/new` | New trade form |
| `*` | Not-found screen with a link to `/trades` |

All navigation is client-side (router links), so it never reloads the page.

As-is: `/` is a hero page with no top bar. Navigation uses `href`, which reloads the page and empties the query cache. There's no not-found route.

## 2. Trade list

### Behaviour

- Columns: expand toggle, Date, Symbol, Direction (Long/Short), Shares, Gross P&L, Sector, Volume, Float. Direction, Shares and P&L come from the API's `summary` (D9); the client doesn't recompute them.
- Gross P&L is shown with a sign (`+25.00`, `−25.00`) and a profit/loss colour. Colour is never the only signal.
- `page` and `limit` live in the URL. Reload and back/forward keep them. Allowed `limit` values: 10, 25, 50.
- While loading the first time: a loading indicator. When changing page: the previous page stays visible with a subtle busy indicator, and nothing jumps.
- Empty (`totalItems = 0`): "No trades yet", with a button to `/trades/new`.
- Request failed: an error message with a Retry button. It never shows "No trades".
- Expanding a row shows its executions (Time, Side, Price, Order, Filled) in API order, plus news and news time if present.
- Times are shown as `HH:mm:ss` in browser local time (D2). Dates use the browser locale's short date.
- Numbers are right-aligned with tabular figures and grouped thousands. `price` is shown exactly as the string the API returned (no float round-trip).
- Delete: from the row (menu or button) → confirm dialog naming the symbol and date → DELETE → the list refetches and a toast confirms. If the last row on a page is deleted, go to the previous page.

As-is: the error state is ignored (it shows "No Trades Found"), the empty row spans 5 of 6 columns, pagination is component state only, there's no delete UI, and `Detail` re-sorts executions with a magic `side === 0`.

## 3. New trade form

### Fields

| Field | Control | Default |
|-------|---------|---------|
| Symbol | Text; upper-case and strip spaces while typing | empty |
| Sector | Text (later: autocomplete from past sectors) | empty |
| Date | Date picker; future dates disabled | Today, local, computed when the form mounts |
| Volume, Float | Integer inputs | empty |
| News | Text | empty |
| News time | Date + time `HH:mm`; date on or before the trade date (D11) | empty; when the time is first entered, the date defaults to the trade date |
| Executions | Editable rows: Side, Price, Order, Filled, Time `HH:mm:ss` | Two rows: BUY, then SELL |

Time fields are **24-hour segmented fields** that behave the same whatever the OS locale (React Aria `TimeField` with `hourCycle={24}` and `granularity="second"`, styled like the shadcn inputs; D13). Never a native `<input type="time">`: its 12/24h format follows the OS locale, so under `en_US` it needs an AM/PM keystroke and stays empty until that's entered (UI spike, 04 §3.1).

### Behaviour

- **One source of truth for rules:** the form validates with the shared schema from `shared/` (API INV-1…INV-6). No hand-written duplicate checks.
- **Building times:** each execution time is combined with the trade date, and the news time with its own date, **in browser local time**, and sent as ISO 8601 with the local offset (API §2.3). Changing the trade date moves every execution to the new date and keeps the clock times. If the news date was equal to the old trade date, it moves too; otherwise it stays.
- **When errors show:** after the first submit attempt, errors appear inline next to the field that caused them and update live as the user edits. They clear only when the input becomes valid, never because the user clicked somewhere.
- **Trade-level errors** (no BUY/SELL pair, not closed) show next to the executions table, not in a toast.
- **Server 400:** each `errors[].pointer` maps to its field and shows inline (e.g. `/executions/1/price` → row 2, Price). Pointers that don't match a field go into a summary above the submit button.
- **Server 5xx or network error:** an error toast. The form keeps every value.
- **Submitting:** the button is disabled and shows progress, so double submit is impossible.
- **Success:** toast "Trade saved" with a "View" action, then the form resets to its defaults (date = today again), and the trades query cache is invalidated.
- **Side control** is controlled by form state and never holds its own copy.
- **Price input** keeps the user's text (`1.50` stays `1.50`). It's validated as a decimal string, never parsed to a float and printed back.
- **Removing rows:** any row can be removed. Fewer than 2 rows is allowed while editing and shows as a validation error on submit.
- **Unsaved changes:** leaving the page with edits asks for confirmation.

### Live summary (D9)

Next to the executions table: shares bought, shares sold, net position (must be 0), average entry, average exit, direction, gross P&L. It updates as the user types, using the shared `summariseTrade` (API §2.4), so it always matches what the list shows after saving. While the trade isn't closed, it shows the net position ("Open: 10 shares") and hides P&L.

As-is:
- `madeAt` is built as `` `${trade.date}${utcIso.slice(10)}` ``, which glues the local date onto a UTC time and moves executions near midnight to the wrong day.
- An empty time sends a date-only `madeAt`.
- Any click anywhere on the page clears all validation errors and the toast.
- Only sector, volume, float and news time are checked client-side, by hand.
- News time is a time only, forced onto the trade date.
- There's no summary or P&L anywhere.
- Server errors show as raw pointers (`executions/0/madeAt`) in a toast.
- `SideToggleButton` holds its own state.
- `initialTradeState.date` is computed once at module load.
- Price goes through `parseFloat`.

## 4. Cross-cutting

- `VITE_API_URL` is validated at startup. If it's missing, the app shows a config error, not `fetch("undefined/api/…")`.
- One `QueryClient` at module scope. No date-adapter provider: date/time fields use `@internationalized/date` values, converted to and from the wire strings at the field boundary.
- Query keys: `['trades', 'list', { page, limit }]` and `['trades', 'detail', id]`. Create and delete invalidate `['trades']`.
- Accessibility: every input has an accessible name, including inputs in the executions table (e.g. "Execution 2 price"). The side control is a two-option radio group or a toggle with `aria-pressed`. Everything is reachable and operable by keyboard. Focus moves to the first invalid field when submit fails.
- No `credentials: 'include'` (there's no auth).

## 5. Invariants

| ID | Invariant |
|----|-----------|
| CL-INV-1 | The client never sends a create request that fails the shared schema |
| CL-INV-2 | What the list shows equals what the API returned: no re-sorting, no reformatting of `price` |
| CL-INV-3 | List state (`page`, `limit`) is fully described by the URL |
| CL-INV-4 | After a create or delete succeeds, no screen shows the stale list |
| CL-INV-5 | A failed submit never loses user input |
| CL-INV-6 | Every time shown or sent is browser local time; every time stored is UTC |

## 6. Acceptance tests

Component/integration tests use Vitest, React Testing Library and MSW to mock the API. `E2E-*` tests use Playwright against the real API and a temp DB.

### Trade list

| ID | Given / When | Then |
|----|--------------|------|
| CL-LS-01 | API returns 0 trades | "No trades yet" and a link to `/trades/new` |
| CL-LS-02 | API returns 500 | Error message and Retry; no "No trades" text; Retry refetches |
| CL-LS-03 | Open `/trades?page=2&limit=10` | Requests `page=2&limit=10`; pager shows page 2 |
| CL-LS-04 | Click next page | URL updates to `page=2`; previous rows stay until the new rows arrive |
| CL-LS-05 | Expand a row | Executions in API order with local `HH:mm:ss`; news shown when present |
| CL-LS-06 | Price `"1.50"` from the API | Shown as `1.50` |
| CL-LS-07 | Delete → cancel | No request sent |
| CL-LS-08 | Delete → confirm | DELETE sent; list refetches; toast shown |
| CL-LS-09 | Delete the only row on page 3 | Navigates to page 2 |
| CL-LS-10 | Open `/trades?limit=7` | Falls back to `limit=25` and corrects the URL |
| CL-LS-11 | API returns a trade with `summary.grossPnl` `"-25.00"`, direction SHORT | Row shows `−25.00` with a loss style and "Short" |
| CL-LS-12 | Open `/` | Lands on `/trades` |

### New trade form

| ID | Given / When | Then |
|----|--------------|------|
| CL-NT-01 | Open the form | Date = today (local); two rows, BUY then SELL |
| CL-NT-02 | Type `" a apl"` in Symbol | Field shows `AAPL` |
| CL-NT-03 | Submit empty form | No request; inline errors on every required field; focus moves to the first |
| CL-NT-04 | After CL-NT-03, click into Sector without typing | Errors still shown |
| CL-NT-05 | After CL-NT-03, fill Sector | Only the Sector error clears |
| CL-NT-06 | Filled > order in row 2 | Inline error on row 2 Filled |
| CL-NT-07 | BUY 100, SELL 90 | Trade-level "not closed" error next to the table; no request |
| CL-NT-08 | Fractional quantity typed | Not accepted / inline error; never sent |
| CL-NT-09 | Price `1.50` typed | Payload `price` is the string `"1.50"` |
| CL-NT-10 | TZ = `Europe/London`, date 2025-07-03, time 00:30:00 | Payload `madeAt` = `2025-07-03T00:30:00+01:00` (regression: today's code sends `2025-07-03T23:30:00.000Z`, which is 00:30 on **4 Jul**) |
| CL-NT-11 | TZ = `America/New_York`, date 2025-02-03, time 19:15:00 | Payload `madeAt` = `2025-02-03T19:15:00-05:00` (regression: today's code sends `2025-02-03T00:15:00.000Z`, which is 19:15 on **2 Feb**) |
| CL-NT-12 | Times set, then date changed | Every time keeps its clock time on the new date |
| CL-NT-13 | API 400 with pointer `/executions/1/price` | Inline error on row 2 Price |
| CL-NT-14 | API 400 with unknown pointer `/foo` | Shown in the summary above Submit |
| CL-NT-15 | API 500 | Error toast; every field keeps its value |
| CL-NT-16 | Click Submit twice fast | One request |
| CL-NT-17 | Success | Toast with View; form back to defaults; `['trades']` invalidated |
| CL-NT-18 | Toggle row 1 to SELL, remove row 2, add a row | Row 1 still SELL; new row defaults to BUY |
| CL-NT-19 | Edit a field, then click the Trades nav | Confirmation prompt |
| CL-NT-20 | axe check on the form and the list | No violations; every execution input has a name |
| CL-NT-21 | News date set to the day before the trade date, time 20:00 | Accepted; payload `newsTime` has the previous date and the local offset |
| CL-NT-22 | News date after the trade date | Inline error on News time; no request |
| CL-NT-23 | News time after the last execution | Inline error on News time |
| CL-NT-24 | Payload `side` values | `"BUY"`/`"SELL"` strings |
| CL-NT-25 | Run under `LANG=en_US.UTF-8` and `en_GB.UTF-8`; type `093000` into a time field | Value is `09:30:00` in both, with no AM/PM step |

Run CL-NT-10 and CL-NT-11 with `TZ` set in the Vitest config (one project per TZ), because `Intl` reads the process timezone.

### Live summary

| ID | Given / When | Then |
|----|--------------|------|
| CL-SUM-01 | BUY 100 @ 1.50, SELL 100 @ 1.75 | Net 0, Long, gross P&L +25.00 |
| CL-SUM-02 | SELL 100 @ 2.00, BUY 100 @ 1.80 | Short, gross P&L +20.00 |
| CL-SUM-03 | BUY 100, SELL 90 | "Open: 10 shares"; no P&L shown |
| CL-SUM-04 | Change a price | Summary updates without submitting |

Exact decimal maths is covered once by SH-02 on the shared function.

### End-to-end smoke

| ID | Flow |
|----|------|
| E2E-01 | Create a valid trade in the form; note the summary P&L → it appears at the top of `/trades` with the same P&L → expand it to see the executions |
| E2E-02 | Delete that trade → it's gone after reload |
| E2E-03 | Submit an invalid trade (not closed) → inline error; nothing created |
