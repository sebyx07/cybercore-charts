# CYBERCORE CHARTS

[![Maintained by developerz.ai](https://img.shields.io/badge/maintained%20by-developerz.ai-6f42c1)](https://developerz.ai)
[![CI](https://github.com/sebyx07/cybercore-charts/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sebyx07/cybercore-charts/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/cybercore-charts)](https://www.npmjs.com/package/cybercore-charts)
[![npm downloads](https://img.shields.io/npm/dm/cybercore-charts)](https://www.npmjs.com/package/cybercore-charts)
[![License: MIT](https://img.shields.io/npm/l/cybercore-charts)](LICENSE)

Neon charts in plain SVG: line, bar, donut, gauge, sparkline, radar, scatter,
heatmap, candlestick, treemap, sankey and timeline in one TypeScript library. No
dependencies. Keyboard and screen-reader access are built in.

[![A mission-control dashboard drawn with Cybercore Charts: live line charts with linked markers and limits, gauges, a radar chart and sparklines, in neon on a dark background](assets/hero.png)](https://sebyx07.github.io/cybercore-charts/dashboard/)

Save this as an `.html` file and open it:

```html
<!doctype html>
<body style="background: #06061a">
  <div id="traffic" style="height: 300px"></div>

  <script src="https://cdn.jsdelivr.net/npm/cybercore-charts@1.1.1/dist/cybercore-charts.umd.min.js"></script>
  <script>
    CyberCharts.createChart('line', '#traffic', {
      data: [
        { x: 'Mon', y: 12 },
        { x: 'Tue', y: 30 },
        { x: 'Wed', y: 18 },
        { x: 'Thu', y: 41 },
      ],
      ariaLabel: 'Requests per day',
      showArea: true,
      responsive: true,
    });
  </script>
</body>
```

The charts are made for dark pages: their text is light and cannot be read on
white.

**[Live demo and playgrounds](https://sebyx07.github.io/cybercore-charts/)** ·
[Docs](https://sebyx07.github.io/cybercore-charts/docs/) ·
[Dashboard example](https://sebyx07.github.io/cybercore-charts/dashboard/) ·
[API reference in one file](llms.txt) · [Upgrading from 0.3](docs/MIGRATION.md)

- **One package.** Scales, paths and colour math are in the library, so
  installing it installs nothing else.
- **SVG, not canvas.** Sharp at any zoom, printable, styleable with CSS.
- **Accessible by default.** Title, description, data table, keyboard
  navigation, reduced motion and high contrast need no configuration.
- **Themeable.** Colours are CSS custom properties. With
  [cybercore-css](https://github.com/sebyx07/cybercore-css) on the page, charts
  follow its theme live.
- **Works where you work.** npm, a script tag, a custom element, React, Ember.
  Safe to import during server rendering.

## Install

### npm, bun, pnpm

```bash
npm install cybercore-charts   # or: bun add cybercore-charts
                               # or: pnpm add cybercore-charts
```

```html
<div id="latency" style="height: 280px"></div>
```

```ts
import { BarChart } from 'cybercore-charts';

const chart = new BarChart('#latency', {
  data: [
    { x: 'api', y: 45 },
    { x: 'db', y: 72 },
    { x: 'cache', y: 8 },
  ],
  ariaLabel: 'Latency by service, in milliseconds',
  responsive: true,
});

// later
chart.update([
  { x: 'api', y: 38 },
  { x: 'db', y: 64 },
  { x: 'cache', y: 9 },
]);
chart.setOptions({ theme: 'magenta' });
chart.destroy();
```

The first argument is an element or a CSS selector. Importing a chart class
bundles that chart only. `createChart('bar', '#latency', options)` does the same
with the chart type as a string, and bundles all of them.

### CDN

The page at the top is complete. Pin the version, so a new release never changes
your page under you. The same file is on unpkg:
`https://unpkg.com/cybercore-charts@1.1.1/dist/cybercore-charts.umd.min.js`. The
[docs page](https://sebyx07.github.io/cybercore-charts/docs/) prints the tag
with a Subresource Integrity hash.

### Custom element

`<cyber-chart>` draws any chart from HTML alone:

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/cybercore-charts@1.1.1/dist/element/auto.js"
></script>

<cyber-chart
  type="donut"
  data='[{"label":"Logs","value":35},{"label":"Media","value":25},{"label":"Backups","value":40}]'
  options='{"ariaLabel":"Storage by kind","centerText":"100 GB","showLabels":false,"legend":{"position":"bottom"}}'
></cyber-chart>
```

`data` is the chart's data (a number for a gauge), `options` every other option.
Attributes hold JSON. The properties of the same names hold objects:

```ts
import 'cybercore-charts/element/auto';

const element = document.createElement('cyber-chart');
element.type = 'scatter';
element.data = [
  { x: 12, y: 3200, size: 40 },
  { x: 55, y: 6900, size: 420 },
];
element.addEventListener('cyber-point-click', (event) => {
  console.log(event.detail.data);
});
document.body.append(element);
```

### Vue, Svelte, Angular, Astro

Use the custom element. Add `import 'cybercore-charts/element/auto';` to the
file that starts your app, then bind `data` and `options` as properties. Assign
a new array to update the chart.

**Vue.** Tell the compiler about the tag, in `vite.config.js`:
`vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === 'cyber-chart' } } })`.

```vue
<script setup>
import { ref } from 'vue';

const rows = ref([
  { x: 'Jan', y: 4 },
  { x: 'Feb', y: 9 },
]);
const options = { ariaLabel: 'Signups by month', showValues: true };
const log = (event) => console.log(event.detail.data);
</script>

<template>
  <cyber-chart
    type="bar"
    :data="rows"
    :options="options"
    @cyber-bar-click="log"
  />
</template>
```

**Svelte**

```svelte
<script>
  let rows = $state([
    { x: 'Jan', y: 4 },
    { x: 'Feb', y: 9 },
  ]);
  const options = { ariaLabel: 'Signups by month', showValues: true };
  const log = (event) => console.log(event.detail.data);
</script>

<cyber-chart type="bar" data={rows} {options} oncyber-bar-click={log}></cyber-chart>
```

**Angular.** Add `CUSTOM_ELEMENTS_SCHEMA` to the `schemas` of the component.

```html
<cyber-chart
  type="bar"
  [data]="rows"
  [options]="options"
  (cyber-bar-click)="log($event)"
></cyber-chart>
```

**Astro.** The page is HTML, so pass JSON:

```astro
---
const rows = [
  { x: 'Jan', y: 4 },
  { x: 'Feb', y: 9 },
];
const options = { ariaLabel: 'Signups by month', showValues: true };
---

<cyber-chart type="bar" data={JSON.stringify(rows)} options={JSON.stringify(options)}></cyber-chart>

<script>
  import 'cybercore-charts/element/auto';
</script>
```

### React

React 18 or later. Every chart option is a prop. The chart is created after
mount, updated in place when props change, and destroyed on unmount.

```tsx
import { CyberBarChart, CyberGaugeChart } from 'cybercore-charts/react';

const latency = [
  { x: 'api', y: 45 },
  { x: 'db', y: 72 },
  { x: 'cache', y: 8 },
];

export function Status() {
  return (
    <>
      <CyberBarChart
        data={latency}
        ariaLabel="Latency by service, in milliseconds"
        orientation="horizontal"
        showValues
        responsive
        style={{ height: 240 }}
        onBarClick={(event) => console.log(event.data)}
      />
      <CyberGaugeChart value={72} label="CPU load" ariaLabel="CPU load" />
    </>
  );
}
```

There is one component per chart, named after its class: `CyberLineChart`,
`CyberHeatmapChart`, `CyberSparkline`. A ref gives you `update`, `setOptions`,
`resize`, `getSVG`, `toSVG` and `getChart`. On the server the components render
an empty container.

### Ember

Ember 5 or later with `ember-modifier` 4 or later. One modifier draws every
chart: the first argument names the chart, the named arguments are its options
and event handlers.

```gts
import { cyberChart } from 'cybercore-charts/ember';

<template>
  <div {{cyberChart "line" data=@points showArea=true responsive=true ariaLabel="Requests per day"}}></div>
</template>
```

In classic templates, re-export it once as `app/modifiers/cyber-chart.js` and
use the dashed name:

```js
export { default } from 'cybercore-charts/ember';
```

```hbs
<div {{cyber-chart 'gauge' value=this.load max=100 label='Load'}}></div>
```

## Charts

Each name links to a playground where you change options and data and copy the
code for vanilla JS, React, Ember or the custom element.

| Chart                                                                         | Class              | What it draws                                                                          |
| ----------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------- |
| [Line](https://sebyx07.github.io/cybercore-charts/charts/line/)               | `LineChart`        | One or several series; straight, smooth or stepped; filled or stacked areas; zoom      |
| [Bar](https://sebyx07.github.io/cybercore-charts/charts/bar/)                 | `BarChart`         | Vertical or horizontal; grouped or stacked series; value labels; linear or logarithmic |
| [Donut](https://sebyx07.github.io/cybercore-charts/charts/donut/)             | `DonutChart`       | Parts of a whole with a centre readout; a full pie with `innerRadius: 0`               |
| [Gauge](https://sebyx07.github.io/cybercore-charts/charts/gauge/)             | `GaugeChart`       | One value against a range, with threshold zones and ticks                              |
| [Sparkline](https://sebyx07.github.io/cybercore-charts/charts/sparkline/)     | `Sparkline`        | A word-sized trend line for table cells and stat tiles                                 |
| [Radar](https://sebyx07.github.io/cybercore-charts/charts/radar/)             | `RadarChart`       | A profile over named axes, on one shared scale or one scale per axis                   |
| [Scatter](https://sebyx07.github.io/cybercore-charts/charts/scatter/)         | `ScatterChart`     | Two quantities per point, a third as bubble size; trend lines; linear or logarithmic   |
| [Heatmap](https://sebyx07.github.io/cybercore-charts/charts/heatmap/)         | `HeatmapChart`     | A matrix of cells or a calendar of days; sequential or diverging colours               |
| [Candlestick](https://sebyx07.github.io/cybercore-charts/charts/candlestick/) | `CandlestickChart` | Open, high, low, close and volume; missing sessions leave a gap                        |
| [Treemap](https://sebyx07.github.io/cybercore-charts/charts/treemap/)         | `TreemapChart`     | Many parts of a whole as areas, with one level of groups                               |
| [Sankey](https://sebyx07.github.io/cybercore-charts/charts/sankey/)           | `SankeyChart`      | Flows between steps as ribbons, with ways back; left to right or top down              |
| [Timeline](https://sebyx07.github.io/cybercore-charts/charts/timeline/)       | `TimelineChart`    | What happened when and for how long: incidents, plans, shifts, traces                  |

Every option, type and default is in [`llms.txt`](llms.txt) and in the types
your editor shows.

## Live data, annotations, export

```ts
import { downloadChart, LineChart } from 'cybercore-charts';

const chart = new LineChart('#load', {
  data: [
    { x: '10:00', y: 52 },
    { x: '10:01', y: 61 },
  ],
  ariaLabel: 'Load, in percent',
  annotations: [
    { type: 'line', y: 80, label: 'Limit', theme: 'magenta' },
    { type: 'band', y: [40, 65], label: 'Normal', theme: 'green' },
  ],
  syncGroup: 'ops',
});

// Add a point, keep the latest 60
chart.append({ x: '10:02', y: 74 }, { window: 60 });

// Save what the page shows, as PNG or SVG
await downloadChart(chart, 'load.png');
```

- **Streaming.** `append()` on line charts and sparklines. Calls between two
  frames are drawn once.
- **Zoom.** `zoom: true` on line charts: drag, Ctrl or Cmd with the wheel, touch
  and keyboard; `chart.zoomTo(from, to)` and the `zoom` event for code.
- **Annotations.** Thresholds, ranges and event markers on line and bar charts,
  included in the accessible description.
- **Linked charts.** Line and bar charts with the same `syncGroup` show the same
  position together.
- **Export.** `downloadChart()` saves a file, `toPNG()` returns a `Blob`,
  `chart.toSVG()` returns markup. Theme colours are written into it.
- **Events.** `chart.on('pointClick', handler)`; React and Ember take
  `onPointClick`, the custom element dispatches `cyber-point-click`.

## Theming with cybercore-css

Every colour a chart uses is a CSS custom property with a built-in fallback.
Load [cybercore-css](https://github.com/sebyx07/cybercore-css) and the charts
take its palette, fonts and accent. Leave it out and they render the same neon
look on their own.

```html
<link
  rel="stylesheet"
  href="https://cdn.jsdelivr.net/npm/cybercore-css@1.0.0/dist/cybercore.min.css"
/>

<section data-theme="magenta">
  <div id="traffic"></div>
</section>
```

The default chart theme, `'accent'`, follows `--color-accent`, so a `data-theme`
on the page or on any section retints the charts inside it, live. Without the
framework, set the same tokens yourself:

```css
:root {
  --color-accent: #ffb000;
  --cyber-magenta-500: #ff3d8b;
  --color-text-secondary: #d0d4dc;
  --font-mono: 'JetBrains Mono', monospace;
}
```

For one chart, use `theme`, or `color` on a series, a point, a segment or a
threshold. The full token list is in [`llms.txt`](llms.txt). An optional
stylesheet adds hover and tooltip polish: `@use 'cybercore-charts/styles';` in
Sass.

## Accessibility

- **Name and description.** The SVG has a `<title>` from `ariaLabel` and a
  `<desc>` from `description`, or a generated summary of the data.
- **Data table.** A visually hidden table of the data follows each chart
  (`dataTable`, up to 500 rows).
- **Keyboard.** One tab stop per chart with data marks. Arrow keys, Page Up,
  Page Down, Home and End move between them, Enter or Space activates one,
  Escape closes the tooltip.
- **Gauges are meters.** A gauge exposes its value, minimum and maximum to
  assistive technology.
- **Preferences.** No animation under reduced motion, stronger text and lines
  under higher contrast. Both follow the system, or `data-motion="reduce"` and
  `data-contrast="high"` on any ancestor.
- **Not colour alone.** Series are named in the legend, the tooltip and the
  table, and the palette is ordered for the common forms of colour blindness.

Give each chart an `ariaLabel` that says what it shows. A contrast, keyboard or
screen-reader problem is a bug: please
[open an issue](https://github.com/sebyx07/cybercore-charts/issues/new/choose).

## Server rendering and browsers

Importing the package in Node is safe: nothing touches the DOM at import time. A
chart needs a DOM to draw, so create it in your framework's mount hook. The
React components, the Ember modifier and the custom element already do. Creating
a chart on the server throws an error that says so.

Current versions of Chrome, Edge, Firefox and Safari. The ES module and CommonJS
builds target ES2022, the UMD bundle ES2020.

## AI agents

**This project is maintained by [developerz.ai](https://developerz.ai).** Its
maintainer agent triages issues, reviews every pull request, merges its own and
the dependency bots' once CI passes (a maintainer merges the rest), and opens
release pull requests. The policy is in
[`.dz/maintainer/maintainer.yml`](.dz/maintainer/maintainer.yml). Breaking
changes and major releases stay with the owner.

- **Using Cybercore Charts in your project?** Point your agent at
  [`llms.txt`](llms.txt), the API reference in one file. Its code samples are
  type-checked against the library on each change. Paste this into your
  project's `CLAUDE.md` / `AGENTS.md`:

  ```markdown
  ## Cybercore Charts

  Charts use the cybercore-charts library. Before writing chart code read
  https://github.com/sebyx07/cybercore-charts/blob/main/llms.txt and use only
  the options listed there.
  ```

- **Working on this repo?** [`CLAUDE.md`](CLAUDE.md) holds the agent
  instructions (`AGENTS.md` points at the same file): commands, layout,
  invariants, how to verify a change. Rendering rules are in
  [`src/CLAUDE.md`](src/CLAUDE.md).

## Contributing

Bug reports and pull requests are welcome, small ones included.
[CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the checks and how pull
requests get merged; [CHANGELOG.md](CHANGELOG.md) has what changed; security
reports go through [SECURITY.md](SECURITY.md).

```bash
bin/setup     # install
bin/dev       # demo site with hot reload
bin/check     # the same gate CI runs
```

Thank you to everyone who has sent a fix or a feature:

[![Contributors](https://contrib.rocks/image?repo=sebyx07/cybercore-charts)](https://github.com/sebyx07/cybercore-charts/graphs/contributors)

## Related

**[cybercore-css](https://github.com/sebyx07/cybercore-css)** is the CSS design
framework these charts take their theme from: components, effects, tokens and
icons with no JavaScript. [Demo](https://sebyx07.github.io/cybercore-css/).

## License

[MIT](LICENSE)

[![Star History Chart](https://api.star-history.com/svg?repos=sebyx07/cybercore-charts&type=Date)](https://star-history.com/#sebyx07/cybercore-charts&Date)
