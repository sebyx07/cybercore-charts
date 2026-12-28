# cybercore-charts

Zero-dependency SVG chart library with a cyberpunk look. TypeScript; React, Ember and custom-element adapters; npm `cybercore-charts`, served by jsDelivr and unpkg (`CyberCharts` UMD global); demo at https://sebyx07.github.io/cybercore-charts/. Public, maintained by the developerz.ai agent (`.dz/`). Companion: cybercore-css (its tokens). The chart types are what `src/charts/index.ts` exports.

## Response rules

- Execute. Lead with the action or the answer; disagree once, with the reason, when the request is wrong.
- Read the code before any claim about it. Report what you verified, not what you assume.
- Terse. Commands, paths, option and token names stay exact.

## Coding rules

- Smallest change that solves the problem correctly. No abstraction before its second caller, no dead code, no shims.
- Mirror the nearest existing chart before writing a new pattern.
- A new option, export or chart gets a test of what it does. A bug fix starts with the failing test.
- Red gate → fix the cause. Never an `eslint-disable`, `@ts-expect-error`, `any`, skipped test, raised size budget or removed guard to get to green.
- Outside contributors are welcome here: finish their pull request rather than redo it, keep their authorship, thank them by handle.

## Invariants (the product's promises)

1. **Zero runtime dependencies.** `dependencies` stays empty; React, Ember and `ember-modifier` are optional peers used only by `src/react/` and `src/ember/`. Guard: `bin/repo-guards`.
2. **SSR-safe.** Importing any entry touches no `window`, `document`, `matchMedia` or `ResizeObserver` (module scope, static initialisers, default parameters included) and has no side effect. Creating a chart without a DOM throws a readable "requires a DOM" error. Guards: `tests/ssr.test.ts`, `check:package` (in Node).
3. **Unique SVG ids per instance.** Every id in a chart's SVG comes from `this.ref(name)`, every reference from `this.url(name)`.
4. **Accessible by default.** `<title>` and `<desc>` on the root (generated when not given), a hidden data table, one keyboard tab stop per chart with arrow-key navigation, no colour-only meaning, a series palette that survives colour blindness, no motion under `prefers-reduced-motion: reduce` or `[data-motion="reduce"]`, higher contrast under `prefers-contrast: more` or `[data-contrast="high"]`. Guard: `tests/a11y.test.ts`.
5. **Tokens from cybercore-css, with fallbacks.** Every colour and the font are `var(--token, fallback)` from `src/utils/theme.ts`: charts follow a cybercore-css theme live (scoped `[data-theme]` included) and render the same neon palette without it. The stylesheet (`src/styles/`) is optional. Guard: `tests/theme.test.ts`.
6. **Public API stability.** Exports of every entry, options and events in `src/types.ts`, public and protected class members (`BaseChart` is exported for subclassing), the `CyberCharts` global, `package.json` `exports`, `cyber-chart*` classes and custom properties: add, never rename, remove, narrow or make required; a default that redraws existing charts is a change too. Guard: `bin/api-diff`.
7. **Output is SVG, and data is text.** No canvas. Labels and tooltips from data are set as text, never parsed as HTML; colours from data pass `safeColor`.
8. **Size budget.** The gzipped bundles, and what importing one chart costs, stay under the budgets in `scripts/check-size.ts`.

Breaking 6, or raising the browser, Node or peer floor, is the owner's decision: stop and ask.

## The loop

| Tier | Command | Grades | When |
|---|---|---|---|
| tightest | `bin/check files <paths>` | those files: lint, format, types, and the tests that import them | after each edit; the only tier allowed when agents share the checkout |
| branch | `bin/check changed` | the same for all that differs from origin/main, and the guards | when the checkout is yours alone |
| fast | `bin/check fast` | guards, lint, format, types, all unit tests | after a slice works |
| full | `bin/check` | all of CI: fast, workflow lint, advisories, docs, build, size, package, demo, browser tests | once, before the PR |

Exit 0 green · **75 environment missing, nothing was graded** (`bin/doctor` names the fix; never "fix" the code) · anything else a check failed: the last lines name the command and how to rerun it. Never trust a piped exit code (`bin/check | tail` reports `tail`). Each CI job runs one shard, `bin/check --shard static|test|build|visual|behaviour`; all but test and build need Docker.

**Finding code:** ask the `ulsp` MCP server before grep: `explore`, `impact`.

## Commands

```bash
bin/setup                      # Node (.nvmrc), bun (package.json), node_modules. Idempotent
bin/doctor                     # what this machine lacks, with the exact fix
bin/dev                        # demo site with hot reload, http://127.0.0.1:5173/cybercore-charts/
PORT=5199 bin/dev --detach     # background server for browser tools; bin/stop ends it
bin/check --help               # tiers, exit codes, what each does not see; <tier> --list prints its steps
bin/new chart <name>           # scaffold a chart: code, registrations, test, playground, docs
bin/api-diff [version]         # public API removed/changed/added vs the published package
bin/docs-check                 # README, llms.txt, MIGRATION: snippets type-check, named options exist
bin/live                       # is production the last release: npm, GitHub, CDNs, the site
bun run test tests/ticks.test.ts       # one test file (-t "<name>" for one test)
bun run lint:fix && bun run format     # autofix
bun run build                  # dist/: ESM, CJS, .d.ts, UMD and UMD min
bun run build:demo && bun run test:visual   # screenshots vs baselines (Docker)
```

No `.env`, no services, no secrets. bun installs, runs the scripts, lints, formats, type-checks and tests; Node runs the build and `scripts/`. In a script write `bun lint --no-script` (`fmt`, `check` too): without it bun runs the script of that name.

## Layout

```
src/            the library; types.ts is the public contract, src/CLAUDE.md has the map
tests/          unit tests (bun test, with Vitest's API) and the gate's own; visual/ is Playwright
demo/           documentation site and playgrounds (React + Vite), GitHub Pages
scripts/        what package.json scripts run; bin/ has the commands above
docs/           MIGRATION, idea/ (intent, direction draft), standards/ (rule → guard)
.github/ .dz/   workflows and forms; maintainer policy, reviewer prompt, scheduled briefs
llms.txt        API reference for AI tools that use the library
```

## Release

Merging a `package.json` version bump to `main` is the release: `release.yml` proves the commit, publishes to npm, then tags it, creates the GitHub release and deploys the site. `bin/release <x.y.z>` prepares that pull request, the weekly `release-due` checkup opens it; procedure: `RELEASE.md`. The site deploys on every push to `main`. `bin/live` tells whether all of it arrived.

## Preventive rules (these bite before any symptom appears)

- **One chart in a test hides id collisions.** Add a gradient, filter, clip path or mask → render two instances and assert their ids differ, or the second draws with the first one's.
- **`role="img"` hides focusable children.** `updateAccessibility()` switches the root to `role="group"` when marks are focusable; do not set the role yourself.
- **Marks are registered, not wired.** Interaction is delegated on the root: call `addItem()` per mark instead of adding listeners, or keyboard users and `destroy()` both miss it.
- **A literal colour ignores the theme.** Use `themeColor`, `seriesColor`, `uiColors`; a new role gets a token with a fallback there, never a hex in a chart.
- **Edge data reaches the path string.** Empty, one point, equal values, zero total, `NaN`, `null`, `Infinity`: test the shape when you touch math, and assert the markup has no `NaN`.
- **Entry animation is requested, not assumed.** `requestEntryAnimation()` in `update()`, `takeEntryAnimation()` in `render()`, frames through `nextFrame()`; a raw `requestAnimationFrame` outlives `destroy()`.
- **Adapters hold no chart logic.** A new option reaches React through the wrapper's typed key list (a missing key fails the type check) and Ember through the modifier's options map.
- **A new chart starts with `bin/new chart`**, which writes every registration. `tests/helpers/options.ts` and `tests/robustness.test.ts` then need its rows to compile.
- **Versions move together.** `package.json`, `VERSION` in `src/index.ts`, and every `cybercore-charts@x.y.z` in `README.md` and `llms.txt` (guard: `bin/repo-guards`). `bin/release` writes them, and the CDN snippet of the site with its hash (`check:cdn`, in the gate and before `npm publish`): sources that change after it need it run again.
- **The tarball is checked, not trusted.** `bun run check:package` installs the packed tarball (npm and bun) and imports every entry: 0.1.0 to 0.2.0 shipped without their ESM, CJS and type files.
- **Docs are part of the change.** An option, export or usage change updates `llms.txt`, `README.md` when a newcomer needs it, the demo, and `CHANGELOG.md` `## [Unreleased]`, in the same pull request. `bin/docs-check` type-checks the snippets: write real code, no `[...]`.
- **Agent-read files are code.** `CLAUDE.md`, `.claude/`, `.dz/`, `.mcp.json`, `llms.txt`: no HTML comments or invisible characters; this file stays under 12,000 characters (`bin/repo-guards`).

## Never

- **No git worktrees.** No `git worktree add`, no `isolation: worktree`. One checkout; parallel agents get disjoint file sets, run only `bin/check files <their paths>`, and do no git at all. The coordinator owns git.
- **Stage by path.** `git add <paths>`, never `-A` or `.`. Never `git stash`, never force-push `main`.
- **Never publish or tag by hand.** No `npm publish`, `npm version` with a tag, `git tag`, `gh release create`. A published version is never republished.
- **Never commit `dist/`**, a secret, or an npm token (publishing is OIDC).
- **No runtime dependency, no required peer, no canvas, no network request** from the library.

## PR conventions

Branch `<type>/<slug>` off `main`. Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`). One concern per PR; a `.github/` change never shares a PR with code (in a large pull request of the owner it is a commit of its own); outside contributors' changes to `.github/`, `bin/`, `.dz/`, `.claude/` are owner-only. Visible change → before/after screenshots at 1440 and 390. User-visible change → a `CHANGELOG.md` `## [Unreleased]` line (credit contributors by handle). Required check: `CI OK`. Skills: `verify-change`, `add-chart`. Commands: `/release`, `/bug-sweep`. Agent: `visual-a11y-reviewer`.

## Where to look (load on demand)

- Rendering rules, extending `BaseChart` → `src/CLAUDE.md`
- Demo site → `demo/CLAUDE.md`
- Workflows, pinning, release lane → `.github/CLAUDE.md`, `RELEASE.md`
- Maintainer policy, checkups → `.dz/README.md`
- Product intent and direction (draft) → `docs/idea/`, index `docs/README.md`
- What users are told: `README.md`, `llms.txt`, `CONTRIBUTING.md`
