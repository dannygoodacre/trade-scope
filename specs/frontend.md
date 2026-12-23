# Trade Scope — Frontend spec

Status: draft v0.1 (2026-12-22). Scope: the React client in `frontend/`. Read [api.md](api.md) first: it is the contract this client consumes, and its goal and non-goals apply here.

## 1. Decisions

| Decision | Reason |
|---|---|
| React 19 + Vite | Already known; fast builds |
| shadcn/ui on Base UI (`nova` preset) + Tailwind v4 | Smallest bundle and no library accessibility violations in the UI spike (§6); components live in the repo, so the look is fully ours |
| React Aria `TimeField`, `DateField` and `DatePicker` for date and time entry | A 24-hour segmented field that ignores the OS locale; native `<input type="time">` doesn't (§6) |
| TanStack Query | Server state, caching and invalidation |
| React Router 8 | Client-side routes; no page reloads |
| API at relative `/api`; Vite proxies it to Express in development | Same origin as the backend (api.md §6), so no CORS and no API URL setting |
| Sonner for toasts, lucide for icons | What shadcn uses |
| Validation and summary from `shared/` | Same rules as the API (api.md §3) |
| Vitest + Testing Library + MSW; Playwright + axe | Component tests without a server; browser tests and accessibility checks in a real browser |

**Allowed dependencies.**
- Runtime: `react`, `react-dom`, `react-router`, `@tanstack/react-query`, `@base-ui/react`, `react-aria-components`, `@internationalized/date`, `tailwindcss`, `@tailwindcss/vite`, `tw-animate-css`, `@fontsource-variable/ibm-plex-sans`, `class-variance-authority`, `cn`, `lucide-react`, `sonner`, `zod`, `big.js`.
- Dev: `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `msw`, `@playwright/test`, `@axe-core/playwright`, `size-limit`, `@size-limit/file`, `@types/*`.
- shadcn may add dependencies for a component it generates; check each against this list and ask about any that aren't on it.

**Conventions.**
- Run npm commands from `frontend/` (or the root with `-w @trade-scope/frontend`).
- Before calling a task done: `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass, and the bundle is within budget (FI7; `npm run size`, after a build).
- Set up shadcn with `npx shadcn@latest init -t vite -b base -p nova --no-monorepo -y < /dev/null`. Without `-p` and a closed stdin it waits on a prompt.
- Add only the components used: `button input select table card badge toggle-group field alert-dialog sonner`.
- Generated code in `src/components/ui/` is ours once added. Lint and format it like the rest, and give a reason in the commit for any hand edit.
- Component tests mock the API with MSW. They cover validation rules, formatting and error states.
- Browser tests (`npm run e2e`) run in Chromium against the real backend with an in-memory DB, in CI on every PR. They're only for what needs a real browser or the real backend: layout, focus, keyboard, navigation, and data that survives a reload.
- Each ticket that builds a screen adds one or two browser tests and an axe scan of each state it adds (FI8). Every test sets up its own data, starting from an empty database.

## 2. Routes

| Path | Screen |
|---|---|
| `/` | Redirects to `/trades` |
| `/trades?page={n}&limit={n}` | Trade list |
| `/trades/new` | New trade form |
| `*` | Not found, with a link to `/trades` |

`/trades/new` is loaded on demand, so the form's code stays out of the first route's budget (FI7). The page title and a loading indicator show until it arrives. If it can't be loaded, a message with a "Reload page" button takes its place, and the rest of the app keeps working. It's a reload because browsers remember a failed import and don't ask for it again. All navigation uses router links. One app shell on every route: top bar with the app name, "Trades", and a primary "New trade" button.

## 3. Trade list

- **Columns:** expand toggle, Date, Symbol, Direction, Shares, Gross P&L, Sector, Volume, Float. Direction, Shares and Gross P&L come from the API's `summary`; the client never recomputes them.
- **Gross P&L** has a sign (`+25.00`, `−25.00`) and a profit or loss colour, with no currency symbol. Colour is never the only signal. Zero has no sign and no colour (`0.00`). Zeros past the second decimal place are dropped (`+1.2000` shows as `+1.20`, `−4.3250` as `−4.325`).
- **Numbers** are right-aligned with tabular figures and thousands grouped with commas, whatever the locale. `price` is shown exactly as the API returned it.
- **Dates and times:** dates as `3 Jul 2025`, times as `HH:mm:ss` in local time, whatever the locale.
- **Paging:** `page` and `limit` live in the URL, so reload and back/forward keep them. `limit` is 10, 25 or 50; any other value falls back to 25 and corrects the URL. An invalid `page` becomes 1 in the same way. Leaving either out means page 1 or 25 rows, and the URL is left alone. Changing `limit` goes to the page that holds the first row on screen. Changing page keeps the previous rows visible until the new ones arrive.
- **States:**
  - First load: a loading indicator.
  - Empty: "No trades yet", with a button to `/trades/new`.
  - Past the last page: "There are no trades on page 99.", with a link to the last page.
  - Request failed: an error message with Retry, never "No trades". If only a refetch of the page on screen failed, its rows stay, with a warning that they may be out of date.
- **Expanded row:** clicking anywhere on a row opens or closes it, except when the click ends a text selection. The toggle button does the same for the keyboard. It shows the executions in API order (Time, Side, Price, Order, Filled), plus news and its time if present. An open row stays open across refetches and page changes until the user leaves the screen.
- **Delete:** a "Delete trade" button in the expanded row, below the executions and news → a confirm dialog naming the symbol and date → DELETE → the list refetches and a toast confirms. Deleting the last row on a page goes to the previous page, replacing the history entry.
  - Cancel and Escape send nothing. Clicking outside the dialog doesn't close it. While the request is pending the dialog stays open, shows progress and can't be closed, because closing it would look like cancelling.
  - The deleted trade leaves the screen at once, even if the refetch fails.
  - Focus returns to the "Delete trade" button after a cancel or a failure, and goes to the page heading after a delete.
  - Error status: the dialog closes, the row stays and an error toast says so. No usable answer: the toast says the trade may not have been deleted. The list refetches after either, because the server may have deleted it.
  - `404`: the trade is already gone, so its row goes away as after a delete, and the toast says it was already deleted.
  - The dialog and the toaster are loaded on the first click (FI7). If that fails, a message appears next to the button.

## 4. New trade form

### Fields

| Field | Control | Default |
|---|---|---|
| Symbol | Text; upper-cases and strips spaces while typing | empty |
| Sector | Select of api.md's 12 sectors, in that order, with type-ahead | none chosen |
| Date | React Aria `DatePicker` (a typeable `DateField` plus a calendar); future dates disabled | Today in local time, computed when the form mounts |
| Volume, Float | Integer text inputs (`inputMode="numeric"`) | empty |
| News | Text | empty |
| News time | `DateField` + `TimeField` (`HH:mm`); date on or before the trade date | empty; the date defaults to the trade date when a time is first entered |
| Executions | Rows of Side, Price, Order, Filled, Time (`TimeField`, `HH:mm:ss`), Remove | Two rows: BUY, then SELL |

Time fields use `hourCycle={24}`, `shouldForceLeadingZeros`, and `granularity="second"` for executions.

Dates are typed and shown as day, month, year with leading zeros (`03/07/2025`), whatever the browser or OS locale, in the same order as the list's `3 Jul 2025`. The calendar is in English and its weeks start on Monday. All of it comes from one fixed locale, `en-GB`, set inside the `DateField`, `DatePicker` and `TimeField` wrappers.

Only the calendar stops a future date from being picked. One can still be typed, and so can a news date after the trade date: a date field is marked invalid only along with a validation message, never by itself.

### Keyboard

- Tab moves across cells. The side control is one tab stop.
- `B` or `S` sets the side when the side control has focus.
- Times are typed as digits: `093105` → `09:31:05`.
- Enter on the last row's time adds a row and focuses its side. React Aria stops key events from bubbling, so the field's `onKeyDown` must call `e.continuePropagation()`.
- Every row has a Remove button. There is no select-then-delete.

### Validation

- Validate with the shared schema (FI1). No hand-written checks.
- Errors appear after the first submit attempt, inline next to the field that caused them, and update live as the user edits. They clear only when the input becomes valid, never on a click elsewhere.
- Trade-level errors (no BUY and SELL, not closed) show next to the executions table.
- On a failed submit, focus moves to the first invalid field.
- shadcn inputs don't link errors for you. One small field wrapper sets `aria-invalid` and `aria-describedby` and renders the message, and every input uses it.

### Submitting

- Each execution time is combined with the trade date, and the news time with its own date, in local time, and sent with the local offset (api.md §3 "Time").
- Changing the trade date moves every execution to the new date and keeps its clock time. The news date moves too if it equalled the old trade date.
- `price` is sent exactly as typed (`1.50` stays `"1.50"`). It accepts at most 4 decimal places.
- While pending, the submit button is disabled and shows progress.
- **`400`:** each `errors[].pointer` maps to its field (`/executions/1/price` → row 2, Price). Pointers that match no field go in a summary above the submit button.
- **`5xx` or network error:** an error toast, and every value stays.
- **Success:** toast "Trade saved", the form resets to its defaults, and `['trades']` is invalidated.
- Leaving the page with unsaved edits asks for confirmation.

### Live summary

Beside the executions table: shares bought, shares sold, net position, direction, average entry, average exit, and gross P&L. It updates as the user types, using the shared `summariseTrade`, so it always matches the list after saving. While the trade isn't closed it shows "Open: 10 shares" and hides P&L.

## 5. Look and feel

- Dark by default. Colours are CSS variables (tokens): background, surface, border, text, muted, accent, profit, loss.
- The UI font is IBM Plex Sans, bundled with the app, so it looks the same on every machine and nothing is fetched from the internet. Its licence ships in `public/licenses/`.
- Page titles are 28 px, medium weight.
- Numbers use `font-variant-numeric: tabular-nums` in the UI font.
- Compact table rows (32–36 px) in the list; comfortable spacing in the form.
- Content max width about 1280 px.

## 6. Checked in the UI spike

2026-12-21. The executions grid was built twice on the same shared logic: shadcn/ui (Base UI) with React Aria `TimeField`, and Mantine 9 with `TimePicker`. Measured with Playwright (Chromium) and axe. The spike code isn't kept in the tree; it's in PR #12's first commit (`78fe8b6`, `planning/spike/`), which GitHub keeps after the branch is deleted.

| | shadcn + React Aria | Mantine 9 |
|---|---|---|
| Keyboard-only entry of a 4-execution trade | 87 keys | 89 keys |
| Library axe violations | 0 | 9 (default dark theme contrast: 3.94:1 and 3.53:1) |
| Page JS + CSS, gzip | 171.7 kB | 187.7 kB |
| Of which library | 74.6 kB (mostly React Aria) | 90.6 kB (43 kB is the stylesheet) |

- Both built the same payload and P&L (+35.00).
- Native `<input type="time">` takes its 12/24-hour format from the OS locale, not the page. Under `en_US` it needs an AM/PM keystroke and stays empty until that's entered.
- Keystroke count comes from our keyboard handling, not the library: both side controls are one tab stop.

**Still to check:** how entry feels to a human, by timing a 4-execution trade (target under 30 s), in F3.

## 7. Project layout

```
frontend/src/main.tsx              Entry: QueryClient (module scope), router
frontend/src/app/                  App shell (holds the toaster), routes, not-found
frontend/src/api/                  Typed fetch client and Problem Details parsing
frontend/src/features/trades/      List: table, pager, expanded row, delete dialog
frontend/src/features/new-trade/   Form: fields, executions grid, live summary, error mapping
frontend/src/components/ui/        Generated shadcn components (ours once added)
frontend/src/components/           FormField wrapper, TimeField, DateField, DatePicker
frontend/src/index.css             Tailwind and tokens
frontend/test/                     Vitest + MSW component tests (FAT*)
frontend/e2e/                      Browser tests (Playwright)
```

## 8. Invariants

Each one needs at least one test, which cites the invariant's ID. IDs are stable: never renumber or reuse one.

- **FI1.** The client never sends a create request that fails the shared schema.
- **FI2.** The list shows what the API returned: no re-sorting, no reformatting of `price`, and no recomputed summary.
- **FI3.** List state (`page`, `limit`) is fully described by the URL.
- **FI4.** After a create or delete succeeds, no screen shows the stale list.
- **FI5.** A failed submit never loses user input.
- **FI6.** Every time shown or sent is local time with its offset. A time field behaves the same whatever the OS locale.
- **FI7.** The first route's JS + CSS stays within **180 kB gzip**, checked by `size-limit` in CI. It counts the files `index.html` loads, not chunks loaded on demand.
- **FI8.** Every control has an accessible name and works by keyboard, and axe reports no violations on any screen.

## 9. Milestones

Each milestone ends with every acceptance test for it passing.

- [x] **F1: Shell.** Tailwind, shadcn, tokens, app shell, routes, not found, API client, bundle budget in CI. Covers FAT1 and FI7.
- [x] **F2: Trade list.** Table, URL paging, states, expanded row, delete. Covers FAT2–FAT7.
- [ ] **F3: New trade.** Fields, executions grid, keyboard, validation, submit, live summary. Includes the human timing check (§6). Covers FAT8–FAT21.
- [ ] **F4: Hardening.** The full create-to-delete journey against the production build, and a last axe and keyboard-only pass on every screen. Covers FAT22–FAT24.

## 10. Acceptance tests

Given / When / Then. Component tests mock the API with MSW; FAT22–FAT24 run against the real backend. Each becomes at least one test, which cites the test's ID. IDs are stable: never renumber or reuse one.

- **FAT1. Routes:** opening `/` lands on `/trades`; an unknown path shows not found; clicking nav links never reloads the page.
- **FAT2. Empty and error:** given 0 trades, the list shows "No trades yet" and a link to `/trades/new`. Given a `500`, it shows an error and Retry, never "No trades", and Retry refetches.
- **FAT3. URL paging:** opening `/trades?page=2&limit=10` requests that page. Clicking next updates the URL, and the previous rows stay until the new ones arrive. `limit=7` falls back to 25 and corrects the URL.
- **FAT4. Row data:** a trade with `summary.grossPnl` `"-25.00"` and direction SHORT shows `−25.00` with the loss style and "Short". A price of `"1.50"` shows as `1.50`.
- **FAT5. Expanded row:** expanding a row shows its executions in API order with local `HH:mm:ss` times, and the news when present.
- **FAT6. Delete:** cancelling the dialog sends nothing. Confirming sends DELETE, refetches and shows a toast.
- **FAT7. Delete last on page:** deleting the only row on page 3 goes to page 2.
- **FAT8. Defaults:** the form opens with today's local date and two rows, BUY then SELL.
- **FAT9. Symbol and sector:** typing `" a apl"` shows `AAPL`. The sector select lists the 12 sectors in api.md's order, typing `fin` with it focused picks `Financials`, and the payload carries the exact spelling.
- **FAT10. First submit:** submitting the empty form sends nothing, shows an inline error on every required field and focuses the first.
- **FAT11. Errors persist:** after FAT10, clicking into Sector without typing keeps every error. Filling Sector clears only its error.
- **FAT12. Execution rules:** filled above order shows an error on that row's Filled. BUY 100 with SELL 90 shows a "not closed" error beside the table and sends nothing. A fractional quantity is never sent. A price with 5 decimal places shows an error on that row's Price.
- **FAT13. Price as typed:** typing `1.50` sends `"1.50"`.
- **FAT14. Local offset:**
    - With `TZ=Europe/London`, date 2025-07-03 and time 00:30:00 send `madeAt` `2025-07-03T00:30:00+01:00`.
    - With `TZ=America/New_York`, date 2025-02-03 and time 19:15:00 send `2025-02-03T19:15:00-05:00`.
- **FAT15. Locale-independent time:** under `LANG=en_US.UTF-8` and `en_GB.UTF-8`, typing `093000` into a time field gives `09:30:00` in both, with no AM/PM step.
- **FAT16. Date change:** changing the trade date after entering times keeps each clock time on the new date.
- **FAT17. News time:** a news date the day before the trade date at 20:00 is accepted and sent with that date and the local offset. A news date after the trade date, or a news time after the last execution, shows an inline error on News time.
- **FAT18. Server errors:** a `400` with pointer `/executions/1/price` shows an error on row 2, Price. An unknown pointer `/foo` shows in the summary above Submit. A `500` shows a toast and every value stays.
- **FAT19. Submitting:** clicking Submit twice quickly sends one request. Success shows a "Trade saved" toast, resets the form and invalidates `['trades']`. The payload's `side` values are `"BUY"`/`"SELL"`.
- **FAT20. Rows:** toggling row 1 to SELL, removing row 2 and adding a row leaves row 1 SELL and the new row BUY. Pressing `S` on a side control sets SELL. Enter on the last row's time adds a row and focuses its side.
- **FAT21. Live summary:** BUY 100 @ 1.50 with SELL 100 @ 1.75 shows net 0, Long and +25.00. SELL 100 @ 2.00 with BUY 100 @ 1.80 shows Short and +20.00. BUY 100 with SELL 90 shows "Open: 10 shares" and no P&L. Changing a price updates the summary without submitting.
- **FAT22. E2E create:** creating a valid trade in the form shows the same P&L in the summary and at the top of `/trades`, and expanding the row shows its executions.
- **FAT23. E2E delete and invalid:** deleting that trade removes it after a reload. Submitting a trade that isn't closed shows an inline error and creates nothing.
- **FAT24. Accessibility:** axe reports no violations on the list, the form, and the form with errors showing. Every execution input has a name like "Execution 2 price". Leaving with unsaved edits asks for confirmation.

## 11. Decisions log

None open.

- **shadcn/ui over Mantine** (2026-12-21), after the UI spike (§6). Mantine needed less page code and owns no component code, but failed contrast with its default dark theme and was heavier.
- **No home page** (2026-12-21): `/` redirects to `/trades`.
- **No "View" on the saved toast** (2026-12-22): there's no trade detail page, and the list is one click away.
- **Bundle budget 180 kB gzip** (2026-12-22), set from the spike's measured 172 kB.
- **No TanStack Table** (2026-12-22): the list only needs columns and which rows are open, which plain React covers. The library took about 10 kB of the first route's budget.
- **Browser tests with each feature, not at the end** (2026-12-23), so layout, focus and accessibility problems show up while a screen is being built.
- **New trade form loaded on demand** (2026-12-22): React Aria is large and only the form needs it.
- **One date format, with the month named** (2026-12-23): in the browser locale's short format, `7/3/25` could be 3 July or 7 March.
- **A delete button in the opened row, not a row menu** (2026-12-23): one action doesn't need a menu, and the menu component alone is about 26 kB.
- **Delete dialog and toasts loaded on demand** (2026-12-23): together they're about 28 kB, which the first route's budget doesn't have room for.
