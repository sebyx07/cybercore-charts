# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). What counts as
public API: the
[migration guide](https://github.com/sebyx07/cybercore-charts/blob/main/docs/MIGRATION.md#what-10-promises).

Releases are cut by merging a `package.json` version bump: see
[RELEASE.md](https://github.com/sebyx07/cybercore-charts/blob/main/RELEASE.md).
Each section below becomes that version's GitHub Release notes.

## [Unreleased]

## [1.1.1] - 2026-12-28

### Fixed

- `TimelineChart`: items that overlap get rows of their own however short they
  are on the axis, also when both start at `now`. An axis with one very large
  number as `min` and `max` draws its items.
- After an update the focus stays on the same heatmap cell or donut segment,
  also when several have one label and swap their values.
- `SankeyChart`: of several links between the same two nodes, the one that has
  the focus keeps it when new data brings them in another order. Tens of
  thousands of links back are laid out in a fraction of a second instead of many
  seconds, and as many nodes in one column take less time too.
- `LineChart` with `zoom`: setting `xAxis.max` no longer moves the view to where
  there is no data. `zoomTo()` counts only points between a fixed `min` and
  `max`, so two stay in view. Switching `zoom` off in the middle of a drag ends
  the drag. A line that runs back in `x` keeps its gaps.
- Linked line charts: charts of categories move together by parts of a category,
  not in whole ones. A chart that joins a zoomed group takes its range, also
  when another member has no data there.
- `LineChart`: `connectNulls` passes over a point with a text as `x` among
  numbers, like over a missing value.
- `GaugeChart`: a size that you set while the gauge is about to follow its
  container is kept. A gauge that is counting to its value stops at once when
  less motion is asked for.
- Demo: the Ember code of the gallery and the playgrounds compiles in a
  TypeScript project, as the React code does.

## [1.1.0] - 2026-12-28

### Added

- `SankeyChart`: flows between nodes as ribbons, left to right or top to bottom.
  It keeps crossings few, leads long links between the nodes, draws cycles as
  ways back, highlights the path through a node or a link, and can run light
  along the links (`animateFlow`), which waits while the pointer is over the
  chart or the focus is in it. In React `CyberSankeyChart`, elsewhere the type
  `'sankey'`.
- `TimelineChart`: lanes of items with a start and an end, for incidents,
  deploys, shifts, project plans, traces and uptime. Items that overlap are
  stacked. Items without an end are drawn as still running, or as not started
  when they begin after `now`, and items without a length as milestones.
  Statuses with a legend, progress, a line for the current moment, annotations,
  and arrow keys that follow the lanes. In React `CyberTimelineChart`, elsewhere
  the type `'timeline'`.
- Stacked areas on line charts: `stacked: true` puts the series on top of each
  other, `'percent'` shows their shares. The tooltip and the data table name the
  total. Series may have missing or negative values and different `x` values.
- Zoom on line charts: with `zoom: true`, drag over a range to look closer, or
  use Ctrl or Cmd with the wheel, a finger, or + and - on a focused point.
  Double click, Escape or the button beside the plot shows everything again, and
  the page still scrolls. `zoomTo(from, to)`, `resetZoom()` and the `zoom` event
  (`onZoom`, `cyber-zoom`) do the same from code. The event says with `active`
  whether the gesture goes on, so a page can wait for its end before it loads
  data. Charts of one `syncGroup` zoom together.
- Logarithmic axes on line, bar and scatter charts: `yAxis: { scale: 'log' }`,
  on scatter charts and horizontal bars `xAxis` too.
- Page Up and Page Down move ten marks at a time.
- The description of a gauge names its zones and where each one ends.
- Custom charts: a mark can have a `key`, by which the focus finds it after an
  update.

### Changed

- Heatmaps, candlestick charts and treemaps with a lot of data draw in 10 to 40%
  less time.
- A line chart of 100,000 points draws in about 15% less time and keeps a third
  less in memory.
- The names of gauge zones are outside the arc where there is room, and are
  written whole or not at all.
- The price axis of a candlestick chart has a tick at both of its ends, unless
  you set them.
- Escape first hides the tooltip of a chart in a dialog, and closes the dialog
  when pressed again.
- TypeScript: `ChartType` has the new members `'sankey'` and `'timeline'`, and
  `ChartEventType` has `'zoom'`, so a `Record<ChartType, …>` of your own now
  needs an entry for each new name too.

### Fixed

- Names in Chinese, Japanese and Korean, and emoji, no longer overlap or run out
  of the chart.
- The tooltip is next to its mark on pages that use CSS `zoom`.
- The names of thin donut segments are moved apart. Those without a place are
  left out.
- A donut segment grows as soon as the pointer is on it, and stays large when
  new data arrives.
- The label of a gauge no longer runs over the arc, and its texts are not
  written over each other.
- An infinite or huge number of ticks, `ticks` on an axis or `tickCount` on a
  gauge, no longer freezes the page: 1,000 are drawn at most.
- An option that is `NaN` has its default instead of breaking the drawing, and
  so has a `padding` or an axis bound that is infinite.
- After an update, the focus and the tooltip stay on the same mark, not on the
  one that took its place.
- A click on an empty part of a chart no longer draws the browser's focus frame
  around it.
- Treemaps play their entry animation.
- Line and bar charts no longer play their entry animation again when
  `setOptions()` gets the same points, as from a React parent that builds `data`
  with every render.
- A responsive gauge no longer causes "ResizeObserver loop" errors.
- The value axes of line and bar charts always name their ends and zero when the
  values have mixed signs, name round numbers on a fixed range, and have names
  when `min` is above `max`.
- Long names left of a plot, wide dates at the ends of its bottom axis and the
  first name under a bar chart are no longer cut off, nor are the names around a
  donut.
- Names no longer run into each other under horizontal bars with long numbers
  and on very low charts, and values on thin segments of stacked bars no longer
  cover each other.
- Scatter charts: long numbers on an axis keep all their digits, and an axis
  with few ticks always has a name.
- A time axis no longer names the same hour twice on the day the clocks go
  forward.
- Linked charts with a fixed `x` range keep their tooltip at the edge of the
  plot.
- The labels of annotations have a smooth outline, without spikes.
- A sparkline without data yet draws empty instead of throwing an error.
- `resize()` ignores an infinite size.
- With the optional stylesheet, the area of a sparkline is as strong as
  `areaOpacity` says, and the dot of a gauge stays at the end of its arc while
  the value moves.
- Ember: `onWillDestroy` is also called when removing an argument replaces the
  chart.
- Demo: the React code of the gallery compiles in a TypeScript project. A third
  of the recipes did not.

## [1.0.1] - 2026-12-28

### Changed

- Documentation comments are stripped from the ES module and CommonJS
  JavaScript, making them about a fifth smaller when compressed. Type
  declarations keep their docs.

### Fixed

- A click is always reported for the mark that was clicked, also when a hover
  handler removes that mark, or when several marks have the same name.
- A line chart no longer draws everything again on every frame while live data
  is outside a fixed axis range.
- The focus returns to a mark when `keyboard` is turned off and on again.
- A candlestick chart does not call the formatter of its x axis when the labels
  are hidden.
- A destroyed chart no longer keeps its SVG in memory when the page still holds
  the chart.

## [1.0.0] - 2026-12-22

Upgrading from 0.3: see the
[migration guide](https://github.com/sebyx07/cybercore-charts/blob/v1.0.0/docs/MIGRATION.md).

### Added

- `RadarChart`: one or several series over named axes, on one shared scale or
  one scale per axis.
- `ScatterChart`: scatter and bubble charts, with trend lines and a marker shape
  per series.
- `HeatmapChart`: a matrix of cells or a calendar of days, with sequential and
  diverging colour scales.
- `CandlestickChart`: open, high, low and close prices with volume bars and gaps
  for missing sessions.
- `TreemapChart`: tiles sized by value, with one level of groups.
- React components for the new charts: `CyberRadarChart`, `CyberScatterChart`,
  `CyberHeatmapChart`, `CyberCandlestickChart`, `CyberTreemapChart`. The Ember
  modifier and `createChart` take `'radar'`, `'scatter'`, `'heatmap'`,
  `'candlestick'` and `'treemap'`.
- `<cyber-chart>`, a custom element for plain HTML and for frameworks without an
  adapter: `cybercore-charts/element`, `cybercore-charts/element/auto`
  (registers the tag on import) and `cybercore-charts/element/jsx` (React
  types).
- `annotations` on line and bar charts: threshold lines, target ranges, event
  markers.
- `append()` on line charts and sparklines adds points without replaying the
  entry animation, with an optional `window` of the latest points.
- `toPNG(chart, options)` returns a PNG `Blob`;
  `downloadChart(chart, filename, options)` saves a PNG or SVG file.
- `syncGroup` links line and bar charts: hovering or focusing one shows the same
  `x` on all of them.

### Changed

- **Breaking (gauge):** a threshold's `value` is where its zone ends, and the
  arc takes the colour of the zone it stops in. It used to take the colour of
  the last threshold it had passed, which disagreed with the painted zones. To
  keep the old arc colours, move each colour to the next threshold.
- **The glow is a soft halo** behind marks that keep their exact shape. It used
  to thicken and bend them, most visibly on bars. `createGlowFilter()` returns
  the new filter. Bars no longer grow on hover.
- A hidden series (`visible: false`) no longer scales the axis of a line chart.
- `label` on an axis of a line, bar or candlestick chart is drawn as its title.
  It was in the hidden data table only.
- A donut with a legend leaves out the labels around the ring when they would
  make the ring very small.
- Long line charts draw faster: 100,000 points in a quarter of the time or less.
- Line, bar, scatter and candlestick charts widen their default left padding to
  fit the names on the y axis, up to a third of the chart. A `padding.left` you
  set is kept.
- `AxisConfig` takes the type of value `formatLabel` gets: `Date` is included on
  the x axis of scatter and candlestick charts and on both axes of a heatmap.
- Numbers under a line chart are written in full.
- Large numbers on the y axis of line and bar charts are shortened ("2.5M")
  where they were cut ("2,50…").
- A bar chart with many categories names every nth one. It drew "…" under each
  bar.
- The tooltip element is inside the chart's container. It was at the end of
  `<body>`.
- On horizontal bars a value with no room beside its bar is written on the bar,
  also with `valuePosition: 'outside'`. It ran out of the chart.

### Deprecated

- The event `legendClick`. No chart ever emitted it.

### Fixed

- A click is reported for the mark that was clicked, also when a hover handler
  redraws the chart.
- Line and scatter charts do not call the formatter of an x axis without labels.
- The x labels of a line chart no longer overlap when dates or numbers are
  unevenly spaced, and only name what a fixed `min` and `max` show.
- A value label with no room on or beside its bar is left out; it was cut off at
  the edge of the chart.
- The ticks of a gauge with a very short scale (0.02 to 0.024) no longer all
  read the same.
- A line chart or sparkline whose values are all equal drew no line while glow
  was on.
- An axis range that is tiny next to its values (1e16 to 1e16 + 4), or an
  infinite `ticks`, froze the page and then threw an error.
- One invalid date, or a series without data, threw an error. Extreme numbers
  put `NaN` into the drawing.
- Marks outside a fixed axis (`min`, `max`) were drawn over the page around the
  chart.
- A lone spike could disappear from a line chart with more points than
  `maxPoints`.
- React: a hover handler that sets state could render without end.
- Tooltips stayed on screen after their mark was gone, were hidden behind modal
  dialogs and ran out of small screens.
- Focus, tooltip and highlight were lost whenever a chart drew again.
- `destroy()` removed a second chart, and elements of the page, from the same
  container.
- A responsive chart in a grid or flex container grew but did not shrink.
- A colour in the data could make the browser load a URL.
- An option set to `undefined` broke some charts instead of using the default.
- `<cyber-chart>` lost points appended right after `data` was set.
- Options that did nothing: `tooltip.followCursor`, `glow.useThemeColor`,
  `animation.easing`, `valuePosition`, `labelPosition`, the `label` of a gauge
  threshold, `scanlines` on donut and gauge charts, `tooltip.formatter` on donut
  charts, `ticks` and `showGrid` on the categories of a bar chart, and
  `classPrefix` in `setOptions()`.
- Points on one day, and very small numbers, all got the same axis label.
- Dates under a line chart were cut at the default size ("Jan 1, 2…"), and the
  last name could run out of the chart.
- Types: a handler that names its data, such as
  `(event: ChartEvent<{ point: DataPoint }>) => void`, was refused by `off()`,
  the React props and the Ember arguments.
- `toSVG()` and `downloadChart()` right after `append()` wrote the previous
  description.
- Descriptions said "1 points", "1 segments" and the like.
- Bars covered the `showValues` numbers of their neighbours.
- A line chart whose series have their own `x` values wrote its axis labels out
  of order and over each other.
- The tooltip jumped to the corner of the page when a hover handler updated or
  destroyed the chart.
- A responsive gauge that had shrunk with its container did not grow back.
- Gauge ticks on a small scale repeated a number: 0, 1, 1 on a scale from 0
  to 1.
- With the optional stylesheet, the points of a line chart and the segments of a
  donut grew from the wrong place.
- The last tick label of a horizontal bar chart was cut at the right edge.
- On iOS a tap beside a chart did not hide its tooltip.
- A chart lost the keyboard focus when an update left it without marks.
- Scatter charts: the crosshair's axis tags were unreadable in forced colours.
- Gauge: `aria-valuenow` stays within the scale; `aria-valuetext` says the real
  value.
- The optional stylesheet prints charts in dark inks on white.
- Every option type can be imported from `/react`, `/ember` and `/element`.
- Entry animations usually did not play, on page load and in responsive charts;
  charts appeared in their final state.
- Text and axes were hard to read with forced colours (Windows contrast themes)
  on a light background. Charts draw in system colours there now.
- The hidden data table extended the scroll area of the page. It sits in a
  wrapper element now: `.cyber-chart__table` still matches, a
  `container > table` selector does not.
- `color` on a data point was ignored by line and bar charts.
- The legend of line and bar charts ran out of narrow charts and ignored
  `legend.position` and `legend.align`.
- The legend of the donut chart ignored `legend.position` and `legend.align`,
  and cut names short to fit the percentage.
- `toSVG()` returned markup that depended on the page. Theme colours, fonts and
  stylesheet rules are written into it now.
- Importing one React component brought every chart into the bundle. It brings
  its own chart only.
- A responsive gauge grows back in a container with a `min-height`, and respects
  a `max-height`.
- The lowest and highest point of a sparkline print in dark inks.

## [0.3.0] - 2026-11-23

### Added

- **Accessibility, on by default.** Every chart has a `<title>` and a `<desc>`
  (`ariaLabel`, and the new `description` option; a summary of the data is
  generated when you give none), a visually hidden data table for screen readers
  (`dataTable`, default `true`, up to 500 rows), and keyboard access
  (`keyboard`, default `true`): one tab stop per chart, arrow keys, Home and End
  between data marks, Enter or Space to activate, Escape to dismiss the tooltip.
  The gauge is exposed as a meter.
- **Theming through cybercore-css tokens.** Every colour is a
  `var(--token, fallback)`: with
  [cybercore-css](https://github.com/sebyx07/cybercore-css) on the page, charts
  follow its palette live, including a `data-theme` set on any ancestor; without
  it they render the built-in neon palette. New theme `'accent'` follows
  `--color-accent`.
- **Preferences.** Reduced motion from the operating system or a
  `data-motion="reduce"` ancestor; higher contrast from the operating system or
  `data-contrast="high"`.
- A series palette ordered to stay distinguishable with the common forms of
  colour blindness (`SERIES_PALETTE`, `seriesColor`).
- `locale` option: numbers and dates in labels, tooltips and descriptions are
  formatted for a BCP 47 locale.
- Date x values get a time scale; the y axis follows the data with rounded
  ticks.
- `ariaLabel`, `description` and `locale` on sparklines.
- **Ember:** the `cyberChart` modifier,
  `import { cyberChart } from 'cybercore-charts/ember'`, for Ember 5 and later.
  One modifier covers every chart.
- **React:** a CommonJS build of `cybercore-charts/react`; the `ChartHandle`
  type for refs.
- **React:** the `cybercore-charts/react` entry starts with a `'use client'`
  directive, so its components can be imported from Next.js App Router server
  components without a client wrapper.
- `cybercore-charts/umd` resolves to the minified browser bundle; `unpkg` and
  `jsdelivr` fields point CDNs at it.
- New exports: `themeColor`, `seriesColor`, `SERIES_PALETTE`, `uiColors`,
  `safeColor`, `prefersReducedMotion`, `prefersHighContrast`, `formatNumber`,
  `formatDate`, `fitLabel`, `createDataTable`, `MAX_TABLE_ROWS`,
  `simplifyIndices`, `simplifyPath`, `downsamplePoints`, `cssEasing`, and the
  types `ChartItem`, `LegendEntry`, `ChartDataTable`, `ThemeShade`.
- For subclasses of `BaseChart`: `createRoot`, `ref` and `url` (instance-scoped
  ids), `addItem`, `updateAccessibility`, `getTableData`, `nextFrame`,
  `refresh`, `renderLegend`.

### Changed

- **Breaking:** the default `theme` is `'accent'` instead of `'cyan'`. Without
  cybercore-css the colour is the same cyan; with it, charts now follow the
  page's accent. Pass `theme: 'cyan'` to pin the old behaviour.
- **Breaking (subclasses of `BaseChart` only):** `createTooltip`,
  `tooltipElement`, `setupResponsive` and `resizeObserver` are gone; the tooltip
  and resize tracking live in the protected `tooltipManager` and
  `responsiveManager`. `showTooltip` takes `(content, anchor, event?)` instead
  of `(content, x, y)`. See [`src/CLAUDE.md`](src/CLAUDE.md) for the new
  extension path.
- **Breaking (Ember):** the `<CyberLineChart>`-style Glimmer components and the
  `cyber-chart` class-based modifier in `src/ember/` are replaced by the
  `cyberChart` modifier. The old ones were never reachable through the package's
  `exports`.
- **Breaking (packaging):** the package ships `dist/` and `src/styles/` only;
  the TypeScript sources and `examples/` are no longer in the tarball. Import
  from `cybercore-charts`, `cybercore-charts/react`, `cybercore-charts/ember` or
  `cybercore-charts/styles`.
- React components create the chart after mount and update it in place when
  props change; under Strict Mode nothing leaks. `useChart` and
  `useChartInstance` accept any chart class with the same lifecycle.
- Creating a chart where there is no DOM (server rendering) throws an error that
  says so ("requires a DOM") instead of a `ReferenceError`. Importing the
  package in Node is safe.
- Large series are faster: 10,000 points and more are downsampled before drawing
  and entry animations are capped. Tooltips are created on first use.
- React and React DOM 18 or later, Ember 5 or later and `ember-modifier` 4 or
  later are the supported peers, all optional.
- The project is maintained by [developerz.ai](https://developerz.ai): pull
  requests are reviewed and merged by its agent once CI is green. See
  [CONTRIBUTING.md](CONTRIBUTING.md).
- Releases are published from CI with npm trusted publishing and provenance when
  the version in `package.json` changes on `main`. The package is no longer
  mirrored to GitHub Packages.

### Fixed

- **The npm package now contains its entry points.** Versions 0.1.0, 0.1.1 and
  0.2.0 were published with only `dist/cybercore-charts.umd.min.js`: the ES
  module, the CommonJS build and the type declarations that `package.json`
  pointed to were missing, so `import 'cybercore-charts'` and
  `cybercore-charts/react` could not be resolved from npm. Only the CDN
  `<script>` worked. The build now produces every file `package.json` names, and
  CI installs the packed tarball and imports each entry before a release.
- Two charts on one page no longer share gradients, filters or clip paths: every
  id inside a chart's SVG is unique to that chart.
- `NaN`, `null` and `Infinity` in data no longer break a path: a line shows a
  gap (or bridges it with `connectNulls`), other charts skip the value.
- `destroy()` cancels pending animation frames and removes the tooltip, the
  resize observer and the data table.
- Right-to-left pages: labels and tooltips are placed correctly.
- Rendering fixes in the line, bar and donut charts (empty data, a single point,
  equal values, zero totals).
- The hidden data table's first column header is no longer empty: it is the
  x-axis label, or "Label" when there is none; the donut's table reads "Label",
  "Value", "Share".
- Donut side labels that do not fit are fitted by shrinking the ring, down to
  half its size, instead of being cut off.
- Gauge value and label text scale with the gauge's radius, and the min/max
  labels are dropped on a gauge too small to hold them clear of the value.
- Gauge tick labels stay inside the SVG at every size; the top label ("50") was
  drawn above the edge on height-limited gauges.

## [0.2.0] - 2026-01-14

Published without its ES module, CommonJS and type files (see 0.3.0, Fixed):
usable only from the CDN `<script>` tag.

### Added

- `BaseChart`, the abstract class every chart extends, exported for custom
  charts; `TooltipManager`, `ResponsiveManager` and `ChartEventEmitter`.
- `maxPoints` and `simplifyTolerance` on line charts: series over the limit are
  simplified (Douglas-Peucker) before drawing.
- `on()` and `off()` on sparklines.
- `escapeHtml` and the `LAYOUT` constants.
- Animations are skipped under `prefers-reduced-motion: reduce`.

### Changed

- Resize handling is throttled to one update per animation frame; the gauge
  animates only its moving parts.
- Options and data are validated: non-finite values are filtered, empty data
  draws an empty chart, zero ranges no longer divide by zero.

### Security

- Tooltip content is built as DOM text instead of `innerHTML`: a label or value
  from your data can no longer inject markup.

## [0.1.1] - 2026-01-14

### Changed

- README screenshots and links to the demo site. No change to the library.

## [0.1.0] - 2026-01-14

Initial release.

### Added

- Line (with area), bar (vertical, horizontal, grouped, stacked), donut and pie,
  gauge and sparkline charts, drawn as SVG with no runtime dependency.
- `createChart(type, container, options)` and the chart classes; the
  `CyberCharts` global for `<script>` use.
- Themes `cyan`, `magenta`, `green`, `yellow`; glow and scanline effects; entry
  animations.
- React components (`cybercore-charts/react`).
- TypeScript types for every option.
- Demo site and `llms.txt`.

[Unreleased]: https://github.com/sebyx07/cybercore-charts/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/sebyx07/cybercore-charts/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/sebyx07/cybercore-charts/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/sebyx07/cybercore-charts/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/sebyx07/cybercore-charts/compare/v0.3.0...v1.0.0
[0.3.0]: https://github.com/sebyx07/cybercore-charts/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/sebyx07/cybercore-charts/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/sebyx07/cybercore-charts/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/sebyx07/cybercore-charts/releases/tag/v0.1.0
