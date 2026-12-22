# UI library spike: executions grid

Throwaway code for 04-ui-ux-plan.md §3. One Vite app, two pages, the same grid built in each:

- `shadcn.html`: shadcn/ui (Base UI, `nova` preset) + Tailwind v4, plus React Aria `TimeField` for times
- `mantine.html`: Mantine 9 with `TimePicker`

Both pages use the same `src/core/` (rules, live summary, keyboard behaviour), so the only difference is the UI library.

## Run

```sh
cd planning/spike
npm install
npm run dev            # open http://localhost:5173, pick a page
```

## Measure

```sh
npm run build
npm run preview &      # serves dist on :4173
LANG=en_GB.UTF-8 npm run measure
```

`measure.mjs` enters a 4-execution trade with the keyboard only, checks that both pages build the same payload and P&L (+35.00), runs axe on the valid state and the error state, and sums the gzip size of each page's JS and CSS. It uses the cached Playwright Chromium at `~/.cache/ms-playwright/chromium-1255`; set `CHROME=` to use another binary. `PAGES=mantine` runs a single page.

Results from 2026-12-21 are in `results-en_GB.json` and written up in `../04-ui-ux-plan.md` §3.1.

## Try it yourself (the human half of the test)

Enter this trade without the mouse and time yourself. Target: under 30 seconds.

| Side | Price | Order | Filled | Time |
|------|-------|-------|--------|------|
| BUY | 1.50 | 100 | 100 | 09:30:00 |
| BUY | 1.60 | 50 | 50 | 09:31:00 |
| SELL | 1.80 | 100 | 100 | 09:40:00 |
| SELL | 1.70 | 50 | 50 | 09:45:00 |

Keys: `B`/`S` on the side control, Tab between cells, type times as digits (`093000`), Enter on the last row's time adds a row. The summary should end at **+35.00**.
