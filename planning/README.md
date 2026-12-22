# Trade Scope rebuild: planning pack

Written 2026-12-21 from an analysis of the pre-rebuild code, now on branch `legacy/main` (`c46382a`, tag `legacy-v0.2.0`). `main` was reset to an empty initial commit on 2026-12-22 for the rebuild.

The repository will be stripped and rebuilt agentically from these files. They are the source of truth: if code and these docs disagree, the docs win until changed on purpose.

## Files

| File | What it holds |
|------|---------------|
| [01-spec-api.md](01-spec-api.md) | API contract, domain invariants, API acceptance tests (`API-*`) |
| [02-spec-client.md](02-spec-client.md) | Client behaviour, invariants, client acceptance tests (`CL-*`, `E2E-*`) |
| [03-issues.md](03-issues.md) | Current defects in backend, frontend and tooling, each mapped to the spec rule that prevents it |
| [04-ui-ux-plan.md](04-ui-ux-plan.md) | UI library decision (D13) and spike results, visual direction, UX improvements |
| [05-release-plan.md](05-release-plan.md) | release-please, Conventional Commits, CI workflows |

## Decisions made (2026-12-21)

| # | Decision | Source |
|---|----------|--------|
| D1 | Spec describes **target** behaviour; each current deviation is noted as "As-is" next to the rule | User |
| D2 | Dates and times are **entered and shown in browser local time**, stored as UTC instants | User |
| D3 | **Whole shares only**; `order`, `filled` positive integers; `price` positive decimal (> 0) | User |
| D4 | **One version for the whole app**, one changelog, release-please | User |
| D5 | Stay on TypeScript full stack (Rust goes in a separate project) | Earlier conversation |
| D6 | `side` is the string `"BUY"` or `"SELL"` in the API, the client and the DB (with a `CHECK` constraint). No TS `enum` | User |
| D7 | Keep the stack: Express 5, Kysely, SQLite, Zod 4, React 19, Vite, TanStack Query | Assumed: nothing in the issues asks to change it (a NestJS migration was considered and dropped) |
| D8 | **Start fresh:** no existing data to keep, so the schema may be redesigned. Test data comes from the generator (#11) | User |
| D9 | **P&L in scope:** a live summary on the form, and P&L and direction in the trade list. Gross P&L only (no fees). Computed by one shared function, never stored | User; "shared function, not stored" assumed |
| D10 | `volume` and `float` are raw share counts | User |
| D11 | The news time is a full date and time **on or before the trade date**, and not after the trade's last execution | User |
| D12 | `/` redirects to `/trades`; the hero page is dropped | User |
| D13 | **UI: shadcn/ui (Base UI) + Tailwind v4**, React Aria (`react-aria-components`) for date and time fields only, TanStack Table for the trade list, Sonner for toasts, lucide icons. MUI is removed | User, after the spike (04 §3.1) |

## Open questions

None. All resolved on 2026-12-21. New questions go here, with the date asked.

## Build order for the agentic rebuild

Each step ends green: lint, typecheck, tests, build.

1. Tooling skeleton: workspaces, one Node version pin, scripts, CI, release-please (05). About 1 hour.
2. Shared schemas, the `Side` values and the P&L function (01 §2–3, §2.4). About 2 hours.
3. API: migrations, endpoints, error format, all `API-*` tests (01). Half a day.
4. Client shell: Tailwind v4, shadcn init (`-b base -p nova`), tokens, app shell and routes (04 §6). About 2 hours.
5. Client features: trade list and new-trade form, all `CL-*` tests (02). One day.
6. E2E smoke tests `E2E-*` (02 §6). About 1 hour.
7. Close every item in 03-issues.md by pointing to the test that covers it.

## Rules for agents working from this pack

- Every acceptance test ID must map to at least one automated test whose name contains the ID, e.g. `it('API-CR-03: rejects fractional shares', …)`.
- Validation rules live once in `shared/` and are used by both API and client. Never re-implement a rule by hand on one side.
- A change to behaviour starts as a change to the spec file, in the same PR.
- Commits and PR titles follow Conventional Commits (05).

## What was verified vs inferred

Run against `legacy/main` (`c46382a`) in a scratch worktree, using the existing `node_modules`:

- Backend `tsc --noEmit`: passes.
- Frontend `tsc --noEmit`: **fails** (TS1294, see 03 V1).
- Backend `vitest run`: **2 of 3 files fail** without a `.env` (03 V2).
- Frontend `vitest run`: 2 of 2 pass.
- `vite build`: passes, one 815 kB chunk (03 V4).
- `eslint .`, `prettier --check .`: pass.
- Starting the backend: **fails** on Node 26.13.1 because the `better-sqlite3` native module was built for Node 22 (03 V3). So I could not run the HTTP probes, and every API behaviour in 03 marked "read" comes from reading the code.
