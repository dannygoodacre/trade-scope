# UI and UX plan

Goal: a fast, keyboard-friendly, dark trading-journal UI, with a smaller bundle and less styling code than the current MUI + `sx` setup. Behaviour rules are in 02-spec-client.md; this file covers look, layout, library choice and UX.

## 1. What's wrong with the UI today

- **Heavy:** one 815 kB JS chunk (MUI core, icons, x-date-pickers, emotion).
- **Styling sprawl:** layout and colour live in inline `sx` objects across components; the theme is just `mode: 'dark'`.
- **Slow entry:** executions are entered with a mouse-oriented MUI TimePicker per row, a select-checkbox-then-delete flow, and a separate add button.
- **Feedback:** errors vanish on click, server errors are raw pointers in a toast, there's no running total to show whether the trade is closed.
- **Navigation:** a hero home page with no nav, and full page reloads.
- **List:** no P&L or direction, no delete, no error state, pagination not in the URL.

## 2. Library options

All options assume React 19 + Vite. Facts checked on 2026-12-21: shadcn/ui made Base UI its default primitive library in July 2026 and still supports Radix; Mantine's current major is 9.x (requires React 19.2+). Bundle sizes are my estimates, not measured.

| Option | What you get | Good | Costs | Fit |
|--------|--------------|------|-------|-----|
| **A. shadcn/ui (Base UI) + Tailwind v4 + TanStack Table** | Components copied into the repo and owned by you | Smallest bundle; full control of look; Tailwind is a strong portfolio signal; the shadcn spike was already planned; a dense table is easy | You build more: data table wiring, time inputs, toasts (Sonner); more decisions | **Recommended** |
| B. Mantine 9 | Batteries included: forms, dates, notifications, modals | Fastest to a complete UI; `@mantine/dates` uses plain date strings with no timezone, which suits D2 | Another all-in-one library like MUI; less distinctive; CSS modules / PostCSS preset | Strong fallback |
| C. React Aria Components + Tailwind | Adobe's unstyled, accessible primitives | Best-in-class date/time fields (segmented, typeable `HH:mm:ss`), best accessibility | Most styling work; fewer ready-made blocks | Use **only for the time/date fields** inside A if shadcn's own don't type well |
| D. Keep MUI 7, restyle | No migration | Least work | Keeps the bundle and `sx` sprawl; doesn't address the move off MUI | Not recommended for a rebuild |

**Decision (D13, 2026-12-21):** A, with React Aria `TimeField`/`DateField` for date and time entry. See §3.1 for the evidence.

## 3. Spike (done 2026-12-21)

Build only the **executions grid** (6 rows, typeable times, side toggle, add/remove rows, inline errors) twice: once with A and once with B.

Judge on:

1. Keystrokes to enter a 4-execution trade, timed. Target: under 30 seconds without the mouse.
2. Production gzip size of the spike page.
3. axe violations: must be 0.
4. Lines of styling code needed.

Pick the winner and record it in README.md decisions.

### 3.1 Spike results (2026-12-21)

Code and how to rerun: `planning/spike/`. Both pages share `src/core/` (rules, summary, keyboard handling), so the differences below come from the libraries.

| Measure | shadcn/ui (Base UI) + React Aria TimeField | Mantine 9 + TimePicker |
|---------|------|---------|
| Same payload and P&L (+35.00) for the scripted trade | ✓ | ✓ |
| Keystrokes, 4-execution trade, keyboard only | 87 | 89 |
| Focus moves to the first invalid field | ✓ | ✓ |
| Works the same under `en_GB` and `en_US` | ✓ | ✓ |
| axe violations caused by the library | 0 | **color-contrast ×9** with default dark theme (teal filled segment 3.94:1, `dimmed` text 3.53:1) |
| Page JS + CSS, gzip | 171.7 kB | 187.7 kB |
| Of which library (minus the 97.1 kB shared React/Zod/big.js chunk) | 74.6 kB (React Aria is most of it; ~28 kB without it) | 90.6 kB (43 kB of it is the full Mantine stylesheet) |
| Raw size | 561 kB | 771 kB |
| Page code I wrote | 200 + 45 (TimeField) lines | 175 lines |
| Component code you then own | 753 lines (generated `components/ui`) + 129 lines CSS tokens | 0 |
| Styling surface | 36 `className` strings | 34 style props + 5 `style`/`styles` |

For reference: the current app's single bundle is 815 kB raw, 251 kB gzip.

Remaining axe hits are spike artefacts, not library issues: the debug payload `<pre>` (shadcn) and heading levels (Mantine).

#### Findings

1. **Native `<input type="time">` is out.** Its 12/24-hour format follows the operating system locale, not the page. Under `en_US` it needs an AM/PM keystroke, and the value stays empty until that's entered (verified in Chromium). Both options must use a segmented 24h field: React Aria `TimeField` or Mantine `TimePicker`. → Client spec §3 should say "24-hour segmented time field, independent of OS locale".
2. **Keyboard flow is decided by our code, not the library.** Both pages took 87–89 keystrokes because both side controls are a single tab stop and the Enter/B/S handling lives in `core/`.
3. **Mantine is less code and wires accessibility for you.** `error=` on an input sets `aria-invalid` and `aria-describedby` automatically; with shadcn I wired both by hand. But its default dark palette fails WCAG AA contrast, which needs a theme override (about 10 lines).
4. **shadcn is smaller and fully yours.** About 16 kB gzip smaller per page, a design you control with tokens, and Tailwind on the CV. The cost is about 900 lines of generated component code and CSS to maintain, plus a second primitive library (React Aria) just for date/time fields.
5. **Friction met:** `shadcn init` hung on an interactive prompt until given `-p nova` and stdin closed. React Aria stops propagation of key events, so Enter-to-add-row needed `continuePropagation()`.

#### Decision

**Chosen: shadcn/ui (Base UI) + Tailwind v4, with React Aria for the date and time fields** (D13). It's smaller, has no accessibility violations out of the box, and gives the look and the portfolio signal you wanted. Mantine was the fallback and is not used.

Not measured: real-human entry time (the script can't judge feel, so do the 30-second test in `spike/README.md`), or the dev-server experience over weeks.

## 4. Visual direction

- **Dark by default** with design tokens (CSS variables): background, surface, border, text, muted, accent, profit (green), loss (red). Keep red and green distinguishable for colour-blind users: pair colour with a sign (`+25.00` / `−12.40`) and an icon or label (Long/Short), never colour alone.
- **Numbers:** `font-variant-numeric: tabular-nums` in the UI font instead of monospace, right-aligned, grouped thousands.
- **Density:** compact table rows (32–36 px) for the list; comfortable spacing in the form.
- **One app shell:** a top bar with the app name, "Trades" and a primary "New trade" button, used on every route. Max content width about 1280 px.
- **Charts later:** if Recharts (#4) is adopted, theme it with the same tokens.

## 5. UX improvements, ranked

1. **Keyboard-first execution grid:** Tab moves across cells; Enter on the last row adds a row; `B`/`S` sets the side when the side cell is focused; times typed as digits (`093105` → `09:31:05`); a delete button on each row (no select-then-delete).
2. **Live trade summary** (D9): shares in/out, net position with a clear "Closed ✓" / "Open: 10 shares", direction, average entry and exit, gross P&L. The Submit button explains why it's blocked.
3. **Inline validation** from the shared schema, persistent until fixed, with focus on the first error (02 §3).
4. **Trade list:** P&L and direction columns, executions count, delete with confirm, URL pagination, proper empty and error states.
5. **Drop the hero page:** `/` opens the trade list (D12).
6. **After saving:** a toast with "View" and the form ready for the next trade, since traders often log several in a row.
7. **Unsaved-changes guard** on the form.
8. **Later:** sector autocomplete from past trades; paste executions from a broker export; filters (symbol, date range).

## 6. Migration steps

The rebuild starts from scratch, so these are build steps, not a port.

1. ~~Run the spike (§3) and record the decision.~~ Done: D13.
2. Set up Tailwind v4 and shadcn, then tokens and the app shell (top bar, layout route, not-found page). About 2 hours.
   - Run `npx shadcn@latest init -t vite -b base -p nova --no-monorepo -y < /dev/null`. Without `-p` and closed stdin it hangs on a prompt (spike).
   - Add only the components used: `button input table card badge toggle-group field dialog dropdown-menu sonner`.
   - The generated `components/ui/` is our code from then on: lint and format it like the rest, and don't hand-edit it without a reason in the commit.
3. Build the trade list: table, pager bound to the URL, expandable row, delete dialog. Cover CL-LS-*. About half a day.
4. Build the new-trade form: header fields, executions grid, summary, error mapping. Cover CL-NT-*. About one day.
   - Start from the spike: `spike/src/core/` (rules → move to `shared/`, keyboard handling) and `spike/src/shadcn/TimeField.tsx`.
   - React Aria stops key events from bubbling. Field-level `onKeyDown` must call `e.continuePropagation()`, or Enter-to-add-row breaks.
   - shadcn inputs don't link errors for you. Build one small field wrapper that sets `aria-invalid` and `aria-describedby` and renders the message, and use it everywhere.
5. Run axe and a keyboard-only pass on both screens (CL-NT-20). About 1 hour.
6. Measure the bundle and compare with today's 815 kB raw / 251 kB gzip. Target: initial route **≤ 180 kB gzip** (the spike page measured 172 kB with React, Zod, big.js, Base UI and React Aria). CI fails the build above that (e.g. `size-limit`).
