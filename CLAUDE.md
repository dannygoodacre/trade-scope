# Agent guide

Instructions for coding agents working in this repo. Humans can read it too: it's how this project is built.

## Read first

1. [specs/api.md](specs/api.md): the contract between the backend and the frontend, the shared domain rules, the project's goal and non-goals, and the repository, CI and release rules.
2. The spec for the component you're working on: [specs/backend.md](specs/backend.md) or [specs/frontend.md](specs/frontend.md).
3. The GitHub issue you're working on.

The specs are the source of truth. If code and spec disagree, stop and ask which one is wrong.

## Working agreement

- **Ask, don't guess.** If the spec doesn't answer a question that changes behaviour, stop and ask the user. Don't pick an answer and carry on. Write the answer into the spec in the same change as the code.
- **Review by running.** When reviewing, run the code in a scratch copy to show real output.
- **Non-goals are hard limits.** If a task seems to need anything in api.md §2, stop and ask.

## Conventions

- Backend conventions (allowed dependencies, tests, checks) are in backend.md §1. Frontend conventions are in frontend.md §1.
- Node version: whatever `.nvmrc` says.
- Every validation rule and the P&L summary live once in `shared/`. Never re-implement a rule on one side.
- Keep README.md true in the same change: its status table, and any setup step, command or setting you add or change.
- Before calling a task done, the root `lint`, `format:check`, `typecheck`, `test` and `build` pass.
- Add a dependency only if it's on the component's allowed list. To add any other, ask first.
- Don't change an invariant (`BI*`, `FI*`) or an api.md contract without updating the spec in the same change. An api.md change can break the other side too, so call it out in the PR.
- Comments explain why, not how. Reference spec rules by their stable ID (`BI2`, `FAT14`) at the code that enforces them and in the tests that check them, alongside the reason rather than instead of it. Never reference a spec section number (`§4`): sections are renumbered when the spec is reorganised.
- No `any` in TypeScript. Take an untyped value as `unknown` and narrow it. If `any` is absolutely necessary, put `// eslint-disable-next-line @typescript-eslint/no-explicit-any -- <why>` above it; the reason says why `unknown` or a real type can't work. Full rule in api.md, "No `any`".
- A shortcut with a known limit gets a comment: `shortcut: <the limit>, <when to upgrade>`.

## Git

- Branch from `main`, one ticket or one concern per branch: `feat/…`, `fix/…`, `docs/…`, `ci/…`, `chore/…`.
- Conventional commits. PR titles are checked by CI and become the squash-merge commit, so they must be conventional too.
- PR descriptions describe the code changes and cite the spec IDs they implement.
- Don't commit, push or open PRs unless asked.
- Releases are cut by release-please from conventional commits on `main`.
