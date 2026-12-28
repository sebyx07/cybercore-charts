# Brief: monthly improvement

Fired on the second Friday of the month (UTC days 8-14, `weeks_of_month: [2]`); cybercore-css takes the first by `schedules: improve` in `.dz/maintainer/maintainer.yml`, as a devops task (`mode: devops`): a shell on a checkout, delivering one pull request.

Once a month, leave cybercore-charts measurably better for the people who use it: one improvement, finished. Read `CLAUDE.md` first: its invariants bind every change.

## 1. Pick one, from the first source that has something

| | Source | Look |
|---|---|---|
| 1 | A person waiting: a contributor's pull request or issue with no answer for 7 days | § 2 |
| 2 | Something broken for users: production, access, rendering | § 3 |
| 3 | A major version that blocks a security fix or a current Node, React or Ember | § 4 |
| 4 | The first line under `## Next` in `docs/idea/direction.md` that can be done now | that file: it is ranked. Skip a line marked *owner* |
| 5 | What moved outside: bytes that grew with no feature to show for it | § 5 |
| 6 | Something false or dead: a claim in `README.md`, `llms.txt`, `docs/` or the demo that the build contradicts; a command in `CLAUDE.md` or `CONTRIBUTING.md` that fails; a helper, dependency or asset that nothing uses (an unused export is public API: the owner's) | `bin/docs-check` sees names, not claims: read |

Two more things found on the way, at most, each filed as its own ask with the evidence. An idea that is good but not for now becomes a line under `## Next`, at its rank, in this pull request. Nothing worth doing is a result: no pull request, no churn.

## 2. People

```bash
R=sebyx07/cybercore-charts
gh pr list -R $R --state open --json number,title,author,isDraft,createdAt,updatedAt,reviewDecision,statusCheckRollup,mergeable
gh issue list -R $R --state open --json number,title,author,createdAt,updatedAt,labels,comments
```

A contributor's pull request that is green and reviewed waits for a person with write access: say so in the answer, and name whatever else holds it (a first-time contributor's CI run waiting for approval, a conflict, an unanswered question). One that is red on something its author cannot fix from a fork (a screenshot, a formatting rule) is yours: push the fix to their branch when the fork allows it, or open a follow-up that carries their commits with authorship kept, and thank them by handle. Never close a contributor's pull request to do it again under the bot's name. A merged outside contributor missing from the README's list is added (`gh api repos/$R/contributors --jq '.[].login'`).

## 3. Broken for users

`bin/live`, then `bin/check` (tests, build, screenshots), then every chart page: `bin/dev --detach`, http://127.0.0.1:5173/cybercore-charts/, with the browser tools of `.mcp.json`; `bin/stop` when done. The `visual-a11y-reviewer` agent does this pass:

- **Names:** every chart has a name and a description, its marks are read one by one as what they show, and its data table is complete.
- **Ids:** no id appears twice on a page with several charts, and every `url(#…)` finds an element of its own chart.
- **Keyboard:** one tab stop per chart, arrow keys between marks, a visible focus indicator, Escape closes the tooltip.
- **Contrast:** axis, value, legend and tooltip text against the surface in each theme: 4.5:1, and 3:1 for large text.
- **Motion:** with `prefers-reduced-motion: reduce` charts draw in their final state at once.
- **Room:** 390 px wide: no sideways scrolling, no names on top of each other or cut off.
- **Data:** `[]`, one point, equal values, negative values, a zero total, `NaN`: no exception, no `NaN` in `chart.toSVG()`.

## 4. Majors, and the frameworks around the library

```bash
bun outdated
gh pr list -R $R --author app/dependabot --state open --json number,title,createdAt,statusCheckRollup
jq .peerDependencies package.json; for p in react ember-source typescript; do bun info "$p" version; done
```

Minors, patches and the audit are Dependabot's and the gate's. Take one major, alone, with its migration guide read. Vite, Rolldown and TypeScript can change what ships: keep a copy of `dist/` from before and read the diff of the unminified bundle; a changed compile target is a raised floor, the owner's. The adapters must work with the current major of React and of Ember: try them on a scratch branch, and widen the range without dropping a major it promises. When a new LTS line of Node is the active one, move `.nvmrc`; `engines.node` is the floor of the people who install the package, and stays. The package has no runtime dependency and no required peer.

## 5. Size

`bun run build && bun run check:size`, against the sizes of the published version. Growth that nothing in `bin/api-diff`'s list of additions explains is the row: a helper copied between charts instead of shared from `src/utils/`, code in `BaseChart` that one chart uses, a module with a side effect on import, a table that could be computed.

## 6. Done means

- A test that failed before the change and passes after it.
- A demo control, `llms.txt`, the adapters and `README.md` when a newcomer needs it, for whatever is new, and a `CHANGELOG.md` `## [Unreleased]` line when users see a difference.
- For anything visible: looked at in the browser at 1440 and 390 wide, with the keyboard, with reduced motion and with forced colours; screenshots before and after in the pull request; baselines re-rendered only for the intended change (`bun run build:demo && bun run test:visual:update`).
- `bin/api-diff` reports nothing removed and no signature narrowed, `bun run check:size` is inside the budget, and the budget is not raised.
- `bin/check` is green.
- Work that came from `## Next`: its line is gone from there.
- One pull request, small enough to review, titled with what it changes; the body has the evidence (the screenshots, the bytes before and after, the upstream page).

Not here: the version (`release-due`), `.dz/maintainer/`, a break of the public API or a raised floor (the owner's: file it). A change under `.github/` never shares a pull request with code: open it on its own and say that it changes CI. The platform's merge gate proves only an action pinned to a commit SHA or a narrowed permission, and holds every other workflow edit for the owner.

## Rows

- `community-waiting`: a contributor has waited more than 7 days (§ 2)
- `broken-for-users`: production, access or rendering is wrong (§ 3)
- `dep-major`: a major that Dependabot could not land, or does not propose (§ 4)
- `next-idea`: the first line of `## Next` that can be done now
- `platform-moved`: the package grew with nothing to show for it (§ 5)
- `false-or-dead`: a claim the build contradicts, or code nothing uses
