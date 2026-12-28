# Standards

How work is done here, and the check that enforces each rule. The rules
themselves live in `CLAUDE.md` (coding rules, preventive rules, never, PR
conventions) and `src/CLAUDE.md` (rendering rules); this page is the map from
rule to guard.

| Rule                                                                                      | Enforced by                                      |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Lint, format, typecheck, tests, build, size, package, demo build, docs                    | `bin/check`, and `CI OK` in CI                   |
| Each of those tools reports a planted mistake, so a green gate means something            | `tests/gate-tools.test.ts`                       |
| No `TODO:` that `bin/new` left behind                                                     | `bin/repo-guards`                                |
| The hash in the site's CDN snippet is the one of the published file                       | `check:cdn` in the gate and before `npm publish` |
| Production serves the last release: npm, GitHub, the CDNs, the site                       | `bin/live`, the last job of a release            |
| CI runs every step of `bin/check`, and nothing can skip or forgive one                    | `bin/repo-guards`, `tests/gate.test.ts`          |
| No runtime dependency, every peer optional, `sideEffects` declared, `dist/` not committed | `bin/repo-guards`                                |
| Importing any entry touches no DOM and has no side effect                                 | `tests/ssr.test.ts`                              |
| Title, description, data table, keyboard access, reduced motion                           | `tests/a11y.test.ts`                             |
| Every colour is a cybercore-css token with a fallback                                     | `tests/theme.test.ts`                            |
| An export, option, event or class member is not removed, renamed or narrowed              | `bin/api-diff`, the reviewer                     |
| The gzipped bundles, and the cost of importing one chart, stay under their budgets        | `scripts/check-size.ts`                          |
| The tarball installs and every entry imports                                              | `scripts/check-package.ts`                       |
| Every snippet and option in `README.md` and `llms.txt` is real                            | `bin/docs-check`                                 |
| `package.json`, `VERSION` and versioned URLs name one version                             | `bin/repo-guards`, `scripts/check-package.ts`    |
| Agent-read files carry no HTML comment or invisible character                             | `bin/repo-guards`                                |
| Visible changes match the committed screenshots                                           | `bun run test:visual`, CI's visual job           |
| The site behaves, with a keyboard too, in Chromium and WebKit                             | `bun run test:behaviour`, CI's behaviour job     |
| Actions pinned to a commit SHA; the release proves the commit first, without caches       | `bin/repo-guards`                                |
| One pinned bun version, one lockfile                                                      | `bin/repo-guards`                                |
| Conventional Commits; one concern per pull request                                        | the reviewer (`.dz/maintainer/reviewer.md`)      |
