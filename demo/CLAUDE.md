# demo/ — the documentation site and playgrounds

React + Vite + TypeScript, deployed to GitHub Pages at https://sebyx07.github.io/cybercore-charts/ by `.github/workflows/deploy.yml` on every push to `main`, except while npm does not have the version `src/data/cdn.json` names: the release deploys it then. It is not part of the npm package: nothing here ships to users of the library.

The site exists to show the charts exactly as they ship, let people change options and data live, and hand them code they can paste.

## Commands

```bash
bin/dev                      # http://127.0.0.1:5173/cybercore-charts/ , hot reload (edits under src/ too)
PORT=5199 bin/dev --detach   # background, for browser tools; bin/stop ends it
CYBERCORE_CSS=../cybercore-css/dist/cybercore.css bin/dev   # try an unreleased cybercore-css build
bun run build:demo           # production build into demo/dist (one HTML file per route)
bun run preview              # serve demo/dist as Pages would
bun run build:demo && bun run test:visual          # page behaviour, and screenshots against the baselines (Docker)
bun run build:demo && bun run test:visual:update   # accept an intended visual change
bun run build && node demo/scripts/bench.mjs   # measure the library, rewrite src/data/benchmarks.json (--sizes: sizes only)
bin/check files demo/src/<file>                    # lint, format and types of one file
```

## Routes

`/` (home), `/charts` (index), `/charts/<type>` (a playground per chart type), `/gallery` (recipes; `#<id>` opens one), `/dashboard`, `/docs` (getting started) and `/docs/features`, `/docs/options`, `/docs/theming`, `/docs/accessibility`, `/docs/performance`, all under the `/cybercore-charts/` base. Real paths (BrowserRouter), one prerendered HTML file each. Links of the old hash-routed site (`#/line-charts`) are redirected by `legacyPath` in `src/routes.ts`.

## Layout

```
index.html              shell; %SITE_…% placeholders are filled from src/site.ts at build time
vite.config.ts          base /cybercore-charts/ ; aliases @cybercore-charts → ../src and cybercore-css
vite/cybercore-css.ts   reads the cybercore-css build in use → virtual:cybercore-css (its themes)
vite/options-reference.ts  parses ../src/types.ts and each chart's defaults → virtual:options-reference
vite/static-pages.ts    after the build: one index.html per route, 404.html, sitemap.xml, llms.txt
scripts/bench.mjs       sizes (from ../scripts/check-size.ts) and timings → src/data/benchmarks.json
src/site.ts             THE source for everything people copy: URLs, install line, CDN snippet
src/routes.ts           the route table as data (titles, descriptions, doc sections); app, prerender,
                        sitemap, docs navigation and command palette share it
src/data/cdn.json       the version people copy and its SRI hash (written by bin/release)
src/data/snippets.ts    hand-written code samples of the home page and the docs
src/data/samples.ts, series.ts   seeded sample data
src/data/recipes.ts     the gallery: one entry per recipe (chart type, data, options, height)
src/playgrounds/        one file per chart: its controls (option, default, help text) and data
src/lib/snippets.ts     turns options and data into ES module, script tag, React, Ember and element code
src/lib/chart-code.ts   those five as tabs, for playgrounds, recipes and the home page
src/lib/reference.ts    reads virtual:options-reference for the options page, tables and palette
src/lib/palette.ts      what the command palette finds, and how it ranks
src/lib/telemetry.ts    the seeded simulation behind the home deck and the dashboard
src/lib/idle.ts         queue that mounts charts one by one while the browser is idle
src/pages/, pages/docs/ one component per route
src/components/         Layout, Dialog, CommandPalette, AnyChart, LazyChart, Controls, DataEditor, …
src/styles/             site.scss and its partials: `site-*` classes reading cybercore-css tokens
public/                 favicon, og.png (rendered by scripts/make-og.mjs), robots.txt
```

## Rules (these bite before any symptom appears)

- **Use the library as a user would.** Charts on the site are the public React components and classes, imported through the `@cybercore-charts` alias to `src/`. Never reach into a chart's internals or patch its output here: a demo-only fix hides the bug from everyone who installs the package.
- **A playground control is the option's documentation.** Each control in `src/playgrounds/` names a real option path, its real default and a help line; the generated code comes from the same definition. A new library option gets a control in the same pull request, and a changed default changes here too.
- **The options reference is generated.** `/docs/options`, the table under each playground and the palette read the TSDoc of `src/types.ts` and the `DEFAULT_OPTIONS` of the chart classes. Wrong text there is fixed in `src/`, never in the demo.
- **Generated code must run as shown.** `src/lib/snippets.ts` prints every version from the live options, and each draws exactly the chart on screen: no option on a playground or recipe that the code leaves out. Hand-written samples live in `src/data/snippets.ts`. Either kind uses only exports and options that exist; the same facts are in `README.md` and `llms.txt`, where `bin/docs-check` type-checks them.
- **Copyable facts come from `src/site.ts`.** Never type a CDN URL, a version or an SRI hash into a page. `bin/release` writes `src/data/cdn.json`, `check:cdn` proves its hash, and `node demo/scripts/sync-cdn.mjs` repairs it from what the CDNs serve; a hand-edited hash makes browsers refuse the script on every page that pasted the snippet.
- **The chrome is cybercore-css as published.** It is a devDependency, imported unmodified. Site styles are `site-*` classes that read its tokens; never define or patch a `cyber-*` class here. The theme switcher sets `data-theme` on `<html>`, and the charts follow because they read the same tokens: do not pass colours to charts to "match" the theme.
- **Every chart on the site has an `ariaLabel`** that says what it shows, and every control has a label. People copy these.
- **Live data respects reduced motion.** The feeds are seeded and paused under `prefers-reduced-motion`, which is also what keeps the visual tests deterministic. Do not add unseeded randomness, today's date or timers that ignore it. A feed also stops while its tab is hidden.
- **Streaming stays under 50 ms per task.** The dashboard adds points with `append()` and re-renders React once a second; slow charts get the same array until their data changes, and redraw in a deferred render. Profile a production build before adding a chart to it.
- **Charts below the fold mount through `LazyChart` or `Deferred`** inside a parent with a fixed height, so they neither block the page nor move it. `src/lib/idle.ts` mounts one for each idle moment: a second in the same moment is drawn in the same task. A screenshot waits until no `.site-deferred` is left.
- **Numbers on the site are measured.** Sizes and timings come from `src/data/benchmarks.json`; sizes are those of `scripts/check-size.ts`, the gate. Run `scripts/bench.mjs` after a change to the library that affects them (`--sizes` takes seconds), and never type one into a page.
- **Routes are declared once.** Add a page to `src/routes.ts`; the prerender, the sitemap, the palette and the document title follow. Add it to the list in `tests/visual/pages.spec.ts` too, which fails when the sitemap has a page it does not test. Links go through the router so the base path is applied.
- **A new or changed page changes a screenshot.** `tests/visual/charts.spec.ts` and `pages.spec.ts` shoot every page; an intended change needs its baseline re-rendered in the pinned image (`bun run test:visual:update`) in the same pull request, and the pull request says so. A cybercore-css bump restyles every page: re-render then too.
- **React is fine here, and only here.** Keep it light: no state library, no CSS-in-JS, no component kit.

## Checks before a pull request

`bin/check` covers lint, types and the demo build. Then look at it: 1440 and 390 wide, keyboard through the changed page, `prefers-reduced-motion` emulated; the `visual-a11y-reviewer` agent does this pass. The README screenshots (`assets/hero.png`, `assets/dashboard.png`) are captures of `/` and `/dashboard` at 1440 wide: retake them when those pages change visibly.
