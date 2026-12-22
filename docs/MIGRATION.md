# From 0.3 to 1.0

Most code runs unchanged: no export, option, event or class name was removed.
Check these points if you use them. The full list is in the
[changelog](../CHANGELOG.md).

## Gauge thresholds

A threshold's `value` is where its zone **ends**, and the arc takes the colour
of the zone it stops in. In 0.3 the painted zones already ended there, but the
arc used the last threshold it had passed, so the two disagreed.

To keep the arc colours you had, move each colour to the next threshold. The
last one goes to `max`:

```ts
import { GaugeChart } from 'cybercore-charts';

// 0.3: green from 0, yellow from 60, magenta from 85
new GaugeChart('#before', {
  value: 72,
  thresholds: [
    { value: 0, theme: 'green' },
    { value: 60, theme: 'yellow' },
    { value: 85, theme: 'magenta' },
  ],
});

// 1.0: green to 60, yellow to 85, magenta to 100
new GaugeChart('#after', {
  value: 72,
  thresholds: [
    { value: 60, theme: 'green' },
    { value: 85, theme: 'yellow' },
    { value: 100, theme: 'magenta' },
  ],
});
```

A value equal to a threshold now belongs to the zone that ends there.

## Options that had no effect

These were documented and ignored. They work now, so a chart that sets them
looks different:

- `color` on a data point of a line or bar chart colours that point or bar.
- `legend.position` and `legend.align` place the legend of line, bar and donut
  charts.
- `label` on an axis of a line, bar or candlestick chart is drawn as its title.
- `tooltip.followCursor`, `glow.useThemeColor`, `animation.easing`,
  `valuePosition` (bar), `labelPosition` (donut), `label` on a gauge threshold,
  `scanlines` (donut and gauge), `tooltip.formatter` (donut), `ticks` and
  `showGrid` on the categories of a bar chart.

Remove the option to get the old look.

## Glow

The glow is a soft halo behind each mark. In 0.3 it also thickened the marks and
bent the edges of bars. If you made lines thinner or bars narrower to make up
for that, undo it.

## Names on the axes

Names that were cut are written in full now, so some charts look different:

- The default left padding of line and bar charts grows to fit the names on the
  y axis, up to a third of the chart. To line up the plots of several charts,
  give them the same `padding.left`.
- Large numbers are shortened: "2.5M" instead of "2,50…".
- A line chart shows fewer dates, each in full. A bar chart with many categories
  names every nth one.

## `formatLabel` may get a `Date`

Line charts already passed one in 0.3, but the type did not say so. Inline
formatters from 0.3 still compile. For dates on a line chart, write the
parameter type:

```ts
import { LineChart } from 'cybercore-charts';

new LineChart('#chart', {
  data: [{ x: new Date(2026, 0, 1), y: 4 }],
  xAxis: {
    formatLabel: (value: number | string | Date) =>
      value instanceof Date ? value.toLocaleDateString() : String(value),
  },
});
```

A formatter typed `(value: number | string) => string` still compiles.

## Values on horizontal bars

With `showValues`, a value that does not fit beside its bar is written on the
bar, in the surface colour. A value that fits in neither place is left out; the
tooltip has it. To give it room beside the bar, raise `padding.right`.

## Your own chart classes

A class that extends a line, bar, donut or gauge chart and overrides
`getPadding()`: it is now called while the chart is constructed, before the
fields of your class are set. Read `this.options` there, not your own fields.

## Print

With `cybercore-charts/styles`, charts print in dark inks on a white surface. To
keep your own colours, set the tokens on `.cyber-chart` in a later
`@media print` rule. With a `classPrefix` of your own, set them on that class:
the chart rules of the stylesheet, print included, are for `cyber-chart`.

## The tooltip element

`.cyber-chart-tooltip` is inside the chart's container. It was at the end of
`<body>`, and still is in browsers without the Popover API. Use the class alone,
not `body > .cyber-chart-tooltip`.

## Small donuts

A donut with a legend leaves out the labels around the ring when they would
shrink it: the legend names the segments. In 0.3 both were drawn, so the ring in
a small box is much larger now.

## Hidden series

A line chart no longer scales its axis to series with `visible: false`, as bar
charts never did. To keep the axis still while series come and go, set
`yAxis.min` and `yAxis.max`.

## The hidden data table

The table for screen readers sits in a wrapper element. `.cyber-chart__table`
still matches it. A selector such as `#chart > table` does not: use
`#chart .cyber-chart__table`.

## Exported markup

`toSVG()` writes the colours, fonts and stylesheet rules of the page into the
markup. A saved chart looks the same everywhere, and an inlined one no longer
follows the theme of the page it is put in.

## Bundle size

The script-tag file (`cybercore-charts.umd.min.js`) contains every chart, so it
is larger than in 0.3. With a bundler you pay for what you import:
`import { LineChart } from 'cybercore-charts'` brings the line chart only.
`createChart`, the custom element and the Ember modifier can draw any chart, so
they bring all of them. If you use `createChart` and size matters, import the
chart class instead.

## What 1.0 promises

From 1.0 the project follows [Semantic Versioning](https://semver.org). These
are public API, and are removed, renamed or narrowed only in a major release:

- the exports of every entry point, and the entry points themselves;
- options, events and instance methods, and the public and protected members of
  `BaseChart` that its types declare;
- the `CyberCharts` global;
- `cyber-chart*` class names and the custom properties the charts read;
- defaults: a minor release does not redraw a chart you did not change.

Minor releases add, patch releases fix.
