# Direction

> **Draft for the owner to correct.** Written on 2026-11-23, updated on
> 2026-12-28 for 1.1, from `README.md`, `CHANGELOG.md` and the pull-request
> history. Two lines come from the owner: 1.0.0 was to be complete and without
> known bugs; and on 2026-12-28 the owner asked for an ambitious 1.1 here and in
> cybercore-css, and left the decisions to the agent. The rest is a reading of
> what the project already does. Edit it in place, then remove this note.
> `scout.survey` stays at its default (`broken_only`) in
> `.dz/maintainer/maintainer.yml` until then.

## What the product is for

Neon charts for a web page with nothing else to install, drawn as SVG by one
TypeScript package: line, bar, donut, gauge, sparkline, radar, scatter, heatmap,
candlestick, treemap, sankey and timeline. They are usable from ES modules,
CommonJS, a `<script>` tag, a custom element, React or Ember, and match a page
styled with cybercore-css. Readers: people who install the npm package or copy a
CDN URL, people who wrap it in a framework, and AI coding tools that read
`llms.txt`.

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

## Next

Found while 1.1 was made, and not done. Ranked: the monthly `improve` run takes
the first line that can be done now, and takes it out of this list. A line
marked _owner_ changes existing charts, and waits for the owner.

1. **Tooltips and keyboard access without points.** A line or radar chart with
   `showPoints: false` has no mark to focus or to hover, and long series are
   drawn that way.
2. **Bars with a line, and a second value axis.** Designed, not built: `lines`
   and `yAxis2` on `BarChart`, `axis: 'right'` on a line or an annotation. The
   second axis takes its names at the grid lines of the first, in the colour of
   its series, and needs a title. Estimated at 1 KB. Until then two charts in
   one `syncGroup` do most of it.
3. **Behaviour tests in Firefox.** They run in Chromium and WebKit. In
   cybercore-css, 1.0 shipped a progress ring that was always full in Firefox.
4. **Moving through very long series.** A step takes 34 to 45 ms with 100,000
   points in view: too slow to look smooth.
5. **Reading order of a sankey.** In browse mode a screen reader meets all links
   before the nodes; the arrow keys have the better order already.
6. **Dependency arrows in a timeline.** Items need ids and arrows a way around
   stacked rows; without that they are clutter.
7. _owner_ **Room for values above a full stack.** The label of a bar that
   reaches the top of the axis is written over the legend; the fix moves the
   plot of existing charts.

## For 2.0

From 1.0 on, changes that break somebody's code wait here for the next major
version:

- `formatLabel` on the x axis of a line chart gets a `Date` for dates, but its
  type says `number | string`, so that formatters written for 0.3 compile. The
  type should name the `Date`.
- The public `generateTicks(-25, 75, 5)` returns -40, 10 and 60, not multiples
  of a round step as its description says. The charts no longer depend on it for
  that.

## Open questions for the owner

- Is the order under "better" right, in particular accessibility ahead of new
  chart types?
- Are adapters beyond React, Ember and the custom element wanted?
