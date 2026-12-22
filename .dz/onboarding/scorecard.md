# AI-first scorecard

> This card is the repository's own — established by the developerz.ai maintainer agent for the maintainers of this repository; each onboarding run rewrites the file whole, the latest run wins, and the same card is stored on the platform.

- Run: `run_65c7086e3c6a4b18985849c5e8508c72`
- Computed: 2026-12-22T19:25:28.582Z
- Reviewed revision: `86d932cada9470054aa27a8b020b5793deae197b`.
- Proof: **incomplete**. Setup and demo startup were checked at the reviewed revision; a demo stop and the full gate were not verified in this run.
- Original onboarding score: 13 of 15 items ok, before the corrections below.

## `policy` — ok

- .dz/maintainer/maintainer.yml already present, left alone
- .dz/maintainer/reviewer.md already present, left alone

## `brain` — ok

- CLAUDE.md already present, left alone

## `roster` — ok

- .claude/agents already present, left alone

## `skills` — ok

- .claude/skills already present, left alone

## `scripts` — ok

- bin/setup already present, left alone
- bin/dev already present, left alone
- bin/check already present, left alone
- bin/stop already present, left alone
- down: ./bin/stop (bin)
- ./bin/setup exited 0 at the reviewed revision.
- `PORT=5199 ./bin/dev --detach` exited 0; the demo URL returned HTTP 200 with `text/html`.
- Demo stop was not checked in this run; the harness stops services at the end of the run.

## `wiring` — ok

- .mcp.json already present, left alone

## `commands` — ok

- .claude/commands already present, left alone

## `access` — ok

- GitHub Actions supplies its own token for CI and release operations.
- npm releases use trusted publishing, not a local token.

## `layout` — gap

- migration to the house layout filed as tasks
- apps/cybercore-charts: 22 move(s) planned as one task

## `smoke_test` — unverified

- tests/ssr.test.ts in the repository
- The onboarding run reported `./bin/check` exited 0; its revision was not recorded.

## `env_example` — ok

- .env.example established

## `agents_md` — ok

- AGENTS.md already present, left alone

## `per_workspace_brains` — ok

- single-package repository: 0 workspaces
- CLAUDE.md already present, left alone

## `docs_readme` — ok

- docs/README.md already present, left alone

## `gate_proved` — unverified

- The onboarding run reported `./bin/check` exited 0; its revision was not recorded and the full gate was not rerun here.
