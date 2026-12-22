# Direction

> **Draft for the owner to correct.** Written on 2026-11-23, facts updated on
> 2026-12-22 for the work towards 1.0, from `README.md`, `CHANGELOG.md` and the
> pull-request history. Except where it says so, nothing here was stated by the
> owner: every line is a reading of what the project already does, not a new
> goal. Edit it in place, then remove this note. Until then, agents treat it as
> maintenance guidance only, and `scout.survey` stays at its default
> (`broken_only`) in `.dz/maintainer/maintainer.yml`.

## What the product is for

Neon charts for a web page with nothing else to install, drawn as SVG by one
TypeScript package: line, bar, donut, gauge, sparkline, radar, scatter, heatmap,
candlestick and treemap. They are usable from ES modules, CommonJS, a `<script>`
tag, a custom element, React or Ember, and match a page styled with
cybercore-css. Readers: people who install the npm package or copy a CDN URL,
people who wrap it in a framework, and AI coding tools that read `llms.txt`.

## What "better" means here

Ranked as the recorded work so far ranks it:

1. **The package people install works.** 0.1.0 to 0.2.0 were published without
   their ESM, CommonJS and type files; the fix, and the check that installs the
   packed tarball, lead 0.3.0 → Fixed.
2. **Nothing users already rely on breaks unannounced.** Exports, options,
   events, classes and custom properties are public API (`CLAUDE.md` §
   Invariants). A break is marked in the CHANGELOG with the way to keep the old
   behaviour, and [`docs/MIGRATION.md`](../MIGRATION.md) collects those of 1.0.
3. **Accessible without effort.** Title, description, data table, keyboard
   access, reduced motion and high contrast, on by default (0.3.0 → Added;
   reduced motion since 0.2.0). The chart types added since have all of them.
4. **Draws any data without breaking.** Empty, single-point, equal, zero-total
   and non-finite data, several charts on one page, large series (0.2.0 →
   Changed; 0.3.0 and 1.0.0 → Fixed).
5. **Follows the page's theme.** Colours are cybercore-css tokens with
   fallbacks, a scoped `data-theme` included (0.3.0 → Added). Exported files
   carry the colours of the page (1.0.0 → Added).
6. **Works where people work.** Server rendering, Next.js server components,
   React Strict Mode, an Ember modifier, CDNs (0.3.0 → Added and Changed), a
   custom element for every other framework (1.0.0 → Added).
7. **Safe with untrusted data.** Tooltip content is text, never markup (0.2.0 →
   Security).
8. **True docs.** The README, `llms.txt` and the demo describe exactly what the
   package exports; `bin/docs-check` type-checks their snippets.
9. **Small, and dependency-free.** No runtime dependency since 0.1.0. The
   bundles have a size budget, and importing one chart does not pay for the
   others.

## Out of bounds

The policy's `triage.non_goals` in `.dz/maintainer/maintainer.yml` is the list
(no runtime dependency, no canvas or WebGL, no required framework, no restyle
away from the cyberpunk default, no renamed public names outside a major
release, among others). It is linked here, not copied.

## 1.0

The owner asked for a 1.0.0 (December 2026): complete, and with no known bugs.
From that release a break waits for the next major version.

## For 2.0

Changes that break somebody's code wait here for the next major version:

- `formatLabel` on the x axis of a line chart gets a `Date` for dates, but its
  type says `number | string`, so that formatters written for 0.3 compile. The
  type should name the `Date`.

## Open questions for the owner

- Is the order above right, in particular accessibility ahead of new chart
  types?
- Are more chart types wanted after 1.0, or does the set of ten stay?
- Does cybercore-charts follow cybercore-css releases (same themes, same
  cadence), or move on its own?
- Are adapters beyond React, Ember and the custom element wanted?
