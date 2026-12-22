# Release plan: release-please

Goal: every merge to `main` updates a release PR. Merging that PR bumps the version, writes `CHANGELOG.md`, tags `vX.Y.Z` and creates a GitHub Release. One version for the whole app (D4).

Facts checked on 2026-12-21: the latest `googleapis/release-please-action` major I could confirm is **v5** (v5.0.0, 22 Apr 2026, moved to Node 24). Option names below come from the release-please manifest docs. Check them against the config schema (`schemas/config.json` in the release-please repo) when setting up.

## 1. Commit and PR conventions

- **Conventional Commits:** `feat:`, `fix:`, `perf:`, `refactor:`, `test:`, `docs:`, `build:`, `ci:`, `chore:`. A breaking change uses `!` (`feat!:`) or a `BREAKING CHANGE:` footer.
- **Squash merge only.** The squash commit message is the PR title, so **the PR title is what release-please reads.**
- Put the issue number in the body (`Closes #12`), not in front of the title. Today's titles like `#5 Refactor …` aren't conventional and would be skipped.
- Optional scopes: `api`, `client`, `shared`, `ci`, e.g. `fix(api): return 400 for malformed JSON`.
- Version effect (pre-1.0): `fix:` → patch, `feat:` → minor, breaking → minor while below 1.0 (because of `bump-minor-pre-major`). `chore:`, `test:`, `ci:` don't trigger a release.

## 2. Files to add

### `release-please-config.json`

```json
{
  "$schema": "https://raw.githubusercontent.com/googleapis/release-please/main/schemas/config.json",
  "release-type": "node",
  "include-component-in-tag": false,
  "bump-minor-pre-major": true,
  "packages": {
    ".": {
      "package-name": "trade-scope",
      "changelog-path": "CHANGELOG.md"
    }
  }
}
```

### `.release-please-manifest.json`

```json
{ ".": "0.2.0" }
```

`0.2.0` is the current version in every `package.json`. The first release after the rebuild would then be `0.3.0`. If you'd rather mark the rebuild as a fresh line, set this to `0.9.0` and release `1.0.0` with a `feat!:` once the spec is done (your call; not needed now).

### Starting point

The rebuild starts from a stripped repo, so add `"bootstrap-sha": "<sha of the first rebuild commit>"` to the config before the first run. That stops release-please from reading the old `WIP` history. Remove it after the first release PR merges.

### Versions of workspace packages

release-please's `node` type bumps the root `package.json`. The workspace packages (`frontend`, `backend`, `shared`) also have `"version": "0.2.0"`. Pick one:

1. **Recommended: remove `version`** from the three private workspace `package.json` files, so there's only one version to keep in sync. Verify that `npm install` still links the workspaces without it (I haven't checked; I expect it to work for `private: true` packages).
2. If something needs those versions (e.g. electron-builder reading `frontend/package.json` for #8), keep them and add to the `"."` package:

```json
"extra-files": [
  { "type": "json", "path": "frontend/package.json", "jsonpath": "$.version" },
  { "type": "json", "path": "backend/package.json", "jsonpath": "$.version" },
  { "type": "json", "path": "shared/package.json", "jsonpath": "$.version" }
]
```

JSON files need the object form with `jsonpath`; a plain string path doesn't update the field. Check whether `package-lock.json` workspace entries also need updating: I couldn't confirm what the `node` type does with them.

## 3. Workflows

### `.github/workflows/ci.yml` (on `pull_request` and `push` to `main`)

1. Checkout, `actions/setup-node` with `node-version-file: .nvmrc`, `npm ci`.
2. `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`.
3. Optional: upload a coverage report.

Every workspace needs `typecheck`, `test` and `build` scripts; the root runs them with `--workspaces --if-present`.

### `.github/workflows/pr-title.yml` (on `pull_request` opened, edited, synchronize)

Lint the PR title as a Conventional Commit, e.g. with `amannn/action-semantic-pull-request` (pin its current major when adding it; I haven't checked the version). Make it a required check.

### `.github/workflows/release-please.yml` (on `push` to `main`)

```yaml
name: release-please
on:
  push:
    branches: [main]
permissions:
  contents: write
  pull-requests: write
jobs:
  release-please:
    runs-on: ubuntu-latest
    outputs:
      release_created: ${{ steps.rp.outputs.release_created }}
      tag_name: ${{ steps.rp.outputs.tag_name }}
    steps:
      - uses: googleapis/release-please-action@v5
        id: rp
        with:
          token: ${{ secrets.RELEASE_PLEASE_TOKEN }}
```

**Token:** with the default `GITHUB_TOKEN`, the release PR won't trigger CI (GitHub blocks workflow-triggered events to avoid loops), so required checks never run on it. Use a fine-grained PAT (contents and pull requests read/write on this repo only) or a GitHub App token, stored as `RELEASE_PLEASE_TOKEN`. A PAT expires, so put the expiry date in your calendar.

**Later hooks:** jobs with `if: needs.release-please.outputs.release_created == 'true'` can build and publish a Docker image to GHCR (#7) or Electron builds attached to the Release (#8). Out of scope now.

## 4. Repository settings (GitHub UI)

- Merge options: squash only; default message = "Pull request title".
- Actions → General: allow GitHub Actions to create and approve pull requests.
- Branch protection on `main`: require `ci` and `pr-title` checks; no direct pushes.
- Add the `RELEASE_PLEASE_TOKEN` secret.

## 5. Steps

Done locally until you choose to push. Pushing and changing repo settings are outward-facing, so you do those or confirm each one.

| # | Step | Time |
|---|------|------|
| 1 | Add `.nvmrc` and `engines`, plus per-workspace `typecheck`/`test`/`build` scripts and root aggregate scripts | 20 min |
| 2 | Add `ci.yml`; run the same commands locally to confirm they pass | 20 min |
| 3 | Add the config and manifest files (§2); decide on workspace versions | 15 min |
| 4 | Add `pr-title.yml` and `release-please.yml` | 15 min |
| 5 | Create the token and secret, and set the repo settings (§4) | 15 min |
| 6 | Merge one `feat:` PR → check that the release PR appears and CI runs on it → merge it → check the tag `v0.3.0`, the Release and `CHANGELOG.md` | 15 min |

Total: about 2 hours, most of it waiting on CI.

## 6. Acceptance checks

| ID | Check |
|----|-------|
| REL-01 | A PR titled `update stuff` fails the `pr-title` check |
| REL-02 | Merging a `fix:` PR opens or updates a release PR proposing `0.2.1` |
| REL-03 | Merging a `feat:` PR makes that PR propose `0.3.0`, and its changelog lists both entries under Features / Bug Fixes |
| REL-04 | CI runs on the release PR (token works) |
| REL-05 | Merging the release PR creates the tag `v0.3.0` (no component prefix) and a GitHub Release, and bumps the root `package.json` |
| REL-06 | `chore:`/`test:` only merges don't propose a release |
