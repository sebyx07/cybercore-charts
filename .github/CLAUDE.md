# .github/ — workflows, Dependabot, issue and pull-request forms

Read before editing anything here. A change under `.github/` never shares a pull request with library or demo code, and outside contributors' changes to it are declined (owner only).

## What runs when

| File | Trigger | Does |
|---|---|---|
| `workflows/ci.yml` | every pull request, push to `main`, and `workflow_call` from `release.yml` | one job per shard of `bin/check`: `static` (guards, lint, format, workflow lint, advisories), `test` (types, unit tests, docs), `build` (library, size, package, demo), `visual` (screenshots), `behaviour` (the site in Chromium and WebKit, always in the image), then the aggregate **`CI OK`** |
| `workflows/release.yml` | push to `main` touching `package.json`, or manual on `main` | publishes to npm only when the version is not on npm yet: `version` → `verify` (calls `ci.yml`) → `publish` (trusted publishing, environment `release`) → `github-release` (tag + release from CHANGELOG) → `site` (starts `deploy.yml`) → `live` (`bin/live --wait 20`). `publish` runs `check:cdn` first: the hash in `demo/src/data/cdn.json` must be the one of the file it is about to publish |
| `workflows/deploy.yml` | every push to `main`, or started by `release.yml` (pull requests build the demo in `ci.yml`, not here) | builds the demo from the library sources, deploys `demo/dist` to GitHub Pages; not while `cdn.json` names a version npm does not have: `release.yml` starts it then |
| `dependabot.yml` | weekly, Monday | bun and GitHub Actions: minor+patch as one PR per ecosystem, majors individually, at most 3 open version-update PRs, 14-day cooldown; no auto-merge workflow. GitHub has no security updates for bun: `bun audit` in the `static` shard finds advisories, `bun audit fix` writes the update |
| `zizmor.yml` | read by the `workflows` job | the one accepted zizmor exception, with its reason |

The release procedure, its failure modes and the one-time setup: `RELEASE.md`.

## Rules (each one has bitten somewhere)

- **`CI OK` is the only required check.** Add or rename jobs freely, but list every job in `ci-ok`'s `needs`, or it stops gating. It accepts nothing but `success`. A change that touches only `*.md` or `docs/` skips the screenshots and nothing else: the first step of the `visual` job decides, and the job still ends green.
- **Every job runs its shard bare**: `run: bin/check --shard <name>`, no `|| true`, no `if:`, no `continue-on-error`, not a copy of the steps. The conditions `ci.yml` does have are listed in `bin/repo-guards`, each with its job and step. That is what makes "green locally" mean "green in CI". Guard: `bin/repo-guards`, and `tests/gate.test.ts` proves it fails for each way to break this.
- **A step of the gate is in two places**: the row in `bin/check` `STEPS` (name, shard, what it needs, command) and `REQUIRED_STEPS` in `bin/repo-guards`. Removing one takes both edits. The `package.json` script a step runs is pinned in `GATE_SCRIPTS` there, too. A new shard needs its own job here.
- **The steps every job repeats are YAML anchors** (`&checkout`, `&node`, `&bun`, `&install`), written once in the first job. actionlint and zizmor read them.
- **Pin every third-party action to a 40-character commit SHA**, with the tag as a trailing comment (`# v7.0.1`). Look one up: `gh api repos/<owner>/<action>/git/ref/tags/<tag> --jq .object.sha` (an annotated tag needs a second hop: `gh api repos/<owner>/<action>/git/tags/<sha> --jq .object.sha`). Guard: `bin/repo-guards`.
- **No cache** in `ci.yml` or `release.yml` (`package-manager-cache: false` on setup-node, `no-cache: true` on setup-bun, which caches the bun executable by default): `release.yml` calls `ci.yml` before it publishes, and a cache a pull request wrote must never be restored in that chain. Guard: `bin/repo-guards`.
- **bun's version is written once**, in `package.json` `packageManager`: setup-bun, `bin/setup` and the dev container read it. Guard: `bin/repo-guards`.
- **No token publishes.** `release.yml` uses npm trusted publishing (`id-token: write`, environment `release`). Never add `NPM_TOKEN` or `NODE_AUTH_TOKEN`. The publish step stays `npm publish`: `bun publish` has no trusted publishing and no provenance. Guard: `bin/repo-guards`.
- **`permissions: contents: read` at the top** of every workflow; a job widens only what it needs. `persist-credentials: false` on every checkout. Never `pull_request_target`. Never an auto-merge workflow: the maintainer agent is the only merger.
- **The Playwright image is pinned in `scripts/visual.sh`** and must match `@playwright/test` in `bun.lock`. Bump both together, then re-render the baselines (`bun run build:demo && bun run test:visual:update`). Dependabot does not track the image.
- **CI compares screenshots without the image first** (`VISUAL_NATIVE=1`): the pull of the 1 GB image took half of the slowest job. The runner gets the same browser build and, through its own fontconfig, only the font packages the image has. What is not green there is judged again in the pinned image, with a warning on the run. That warning on every run means the runner has drifted: compare the font list in `scripts/visual.sh` with Playwright's `nativeDeps.ts`.
- **Workflow file names are read by name**: the `repo-score` and `release-due` briefs (`.dz/schedules/`) and Pages read `ci.yml`, `release.yml` and `deploy.yml`; npm's trusted publisher is bound to `release.yml`. Do not rename them.
- **Untrusted input never reaches a `run:` line by interpolation.** Pass `${{ … }}` values through `env:` and quote the variable, as the existing steps do. zizmor enforces it.

## Lint a workflow change locally

```bash
bun run lint:workflows   # actionlint, zizmor, and shellcheck for bin/ and scripts/ (Docker)
bin/repo-guards
```

`scripts/lint-workflows.sh` is the one place that pins the three tools.

## Issue and pull-request forms

`ISSUE_TEMPLATE/*.yml` ask for what triage needs (`.dz/maintainer/maintainer.yml` `required_fields`): minimal code, expected, actual, version, environment. The version placeholder in `bug_report.yml` is static text; a release pull request may refresh it. `PULL_REQUEST_TEMPLATE.md` mirrors the checklist in `CONTRIBUTING.md`: change both together. Keep the tone welcoming: these are the first thing a new contributor reads.
