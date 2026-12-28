/** The hand-written code samples of the home page and the docs. */

export const VANILLA_USAGE = `import { LineChart } from 'cybercore-charts';

const chart = new LineChart('#traffic', {
  data: [
    { x: 'Mon', y: 12 },
    { x: 'Tue', y: 30 },
    { x: 'Wed', y: 18 },
  ],
  showArea: true,
  responsive: true,
  ariaLabel: 'Requests per day',
});

chart.update(nextData);   // new data, same chart
chart.destroy();          // removes the SVG, observers and tooltip`;

export const REACT_USAGE = `import { CyberLineChart } from 'cybercore-charts/react';

export function Traffic({ data }) {
  return (
    <CyberLineChart
      data={data}
      showArea
      responsive
      ariaLabel="Requests per day"
      style={{ height: 320 }}
      onPointClick={(event) => console.log(event.data)}
    />
  );
}`;

export const EMBER_USAGE = `import { cyberChart } from 'cybercore-charts/ember';

<template>
  <div
    style="height: 320px"
    {{cyberChart "line"
      data=@data
      showArea=true
      responsive=true
      ariaLabel="Requests per day"
      onPointClick=@onSelect
    }}
  ></div>
</template>`;

export const REACT_REF = `import { useRef } from 'react';
import { CyberDonutChart } from 'cybercore-charts/react';

export function Storage({ segments }) {
  const chart = useRef(null);

  const download = () => {
    const svg = chart.current.toSVG();   // the chart as an SVG string
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    window.open(url);
  };

  return (
    <>
      <CyberDonutChart ref={chart} data={segments} ariaLabel="Storage by volume" />
      <button type="button" onClick={download}>Export SVG</button>
    </>
  );
}`;

export const REACT_HOOK = `import { LineChart } from 'cybercore-charts';
import { useChart } from 'cybercore-charts/react';

// useChart mounts any chart class, including your own BaseChart subclass.
export function Traffic({ data }) {
  const ref = useChart(LineChart, { data, responsive: true });
  return <div ref={ref} style={{ height: 320 }} />;
}`;

export const NEXT_USAGE = `'use client';

// The components draw after mount, so they belong in a client component.
// On the server they render an empty container: give it a height and the
// page does not shift when the chart appears.
export { CyberLineChart } from 'cybercore-charts/react';`;

export const EMBER_CLASSIC = `// app/modifiers/cyber-chart.js
export { default } from 'cybercore-charts/ember';`;

export const EMBER_CLASSIC_TEMPLATE = `<div
  style="height: 240px"
  {{cyber-chart "gauge"
    value=this.load
    max=100
    label="Core load"
    onCreated=this.keepChart
  }}
></div>`;

export const ELEMENT_USAGE = `<!-- Data and options as JSON attributes -->
<cyber-chart type="gauge" data="72" options='{ "label": "Core load" }'></cyber-chart>

<!-- Or as properties: anything goes, functions and dates included -->
<cyber-chart id="traffic" type="line" style="height: 320px"></cyber-chart>

<script type="module">
  import 'cybercore-charts/element/auto';

  const traffic = document.querySelector('#traffic');
  traffic.data = points;
  traffic.options = { showArea: true, responsive: true, ariaLabel: 'Requests per day' };

  traffic.addEventListener('cyber-point-click', ({ detail }) => console.log(detail.data));

  // The chart itself, once the assignments above are drawn
  socket.onmessage = ({ data }) => traffic.chart.append(JSON.parse(data), { window: 60 });
</script>`;

export const ELEMENT_DEFINE = `import { defineCyberChart } from 'cybercore-charts/element';

// Importing registers nothing, which is what a server wants. Name the tag yourself:
defineCyberChart('app-chart');`;

export const THEME_ATTRIBUTE = `<!-- The whole page -->
<html data-theme="magenta">

<!-- Or one region -->
<section data-theme="amber">
  <div id="heat"></div>
</section>`;

export const THEME_OPTIONS = `// Pin a hue, whatever the page theme is
new LineChart('#errors', { data, theme: 'magenta' });

// Colour one series or one segment yourself
new LineChart('#traffic', {
  data: [
    { id: 'in', name: 'Inbound', data: inbound },
    { id: 'out', name: 'Outbound', data: outbound, color: '#b388ff' },
  ],
});`;

export const THEME_TOKENS = `/* Without cybercore-css: set the tokens the charts read */
:root {
  --color-accent: #7cf;
  --color-accent-light: #aef;
  --color-accent-dark: #38a;
  --color-text-secondary: #9aa3b5;
  --color-border-default: #2a2f3d;
}`;

export const THEME_PALETTE = `/* The palette is six custom properties: set them where you want them */
.brand {
  --cyber-cyan-500: #6cf;
  --cyber-magenta-500: #f6a;
  --cyber-yellow-500: #fd6;
}`;

export const THEME_CONTRAST = `<!-- Follow the visitor's settings: nothing to do.
     Or force them for one region: -->
<section data-contrast="high" data-motion="reduce">
  <div id="chart"></div>
</section>`;

export const A11Y_OPTIONS = `new BarChart('#regions', {
  data,
  ariaLabel: 'Requests per region',                    // the accessible name
  description: 'Tokyo leads with 84 thousand requests.', // replaces the generated summary
  locale: 'en-GB',                                      // number and date formatting
  dataTable: true,                                      // hidden table of the values (default)
  keyboard: true,                                       // arrow-key navigation (default)
});`;

export const PERFORMANCE_IMPORT = `// Ships the line chart
import { LineChart } from 'cybercore-charts';

// Ships every chart: the type is only known when the page runs
import { createChart } from 'cybercore-charts';`;

export const PERFORMANCE_APPEND = `const chart = new LineChart('#live', {
  data: history,
  showPoints: false,
  animate: false,
  responsive: true,
});

// Keep the latest 1,000 points. Calls between two frames are drawn together.
socket.onmessage = ({ data }) => {
  const { time, value } = JSON.parse(data);
  chart.append({ x: time, y: value }, { window: 1000 });
};`;

export const FEATURE_APPEND = `// One point, or several
chart.append({ x: Date.now(), y: 42 });
chart.append([{ x: 61, y: 40 }, { x: 62, y: 44 }]);

// A sliding window, and the series to extend
chart.append({ x: 63, y: 41 }, { series: 'inbound', window: 60 });

// Sparklines take plain numbers
spark.append(42, { window: 32 });

// In React, reach the chart through its ref
ref.current.getChart()?.append({ x: 63, y: 41 }, { window: 60 });`;

export const FEATURE_ANNOTATIONS = `new LineChart('#latency', {
  data,
  annotations: [
    { type: 'line', y: 150, label: 'Limit', theme: 'magenta' },         // a threshold
    { type: 'line', x: '14:00', label: 'Deploy 4.2' },                   // an event
    { type: 'band', y: [60, 110], label: 'Normal', theme: 'green' },     // a target range
    { type: 'band', x: ['18:00', '20:00'], label: 'Maintenance' },       // a time window
    { type: 'point', x: '15:00', y: 212, label: 'Worst minute' },        // one spot
  ],
});`;

export const FEATURE_ZOOM = `const chart = new LineChart('#visits', { data: visits, zoom: true });

chart.zoomTo(new Date(2026, 2, 1), new Date(2026, 2, 31));
chart.on('zoom', ({ data }) => {
  if (!data.active) {
    console.log(data.zoomed, data.from, data.to);
  }
});
chart.resetZoom();`;

export const FEATURE_SYNC = `// Any line or bar chart with the same id joins in
new LineChart('#requests', { data: requests, syncGroup: 'checkout' });
new BarChart('#errors', { data: errors, syncGroup: 'checkout' });`;

export const FEATURE_EXPORT = `import { downloadChart, toPNG } from 'cybercore-charts';

await downloadChart(chart, 'requests.png');   // at twice the size on screen
await downloadChart(chart, 'requests.svg');   // colours and fonts written into the file

const blob = await toPNG(chart, { scale: 3, background: '#0d0e14' });
const markup = chart.toSVG();                 // a string`;

export const FEATURE_EVENTS = `chart.on('pointClick', ({ data }) => {
  console.log(data.series.name, data.point.x, data.point.y);
});

// Enter and Space fire the same events as a click
donut.on('segmentClick', ({ data }) => openDetails(data));`;

export const DASHBOARD_SOURCE = `import { useEffect, useMemo, useRef } from 'react';
import { CyberLineChart } from 'cybercore-charts/react';
import 'cybercore-css';

const SYNC = 'relay-7';

export function Telemetry({ history, feed, incidents }) {
  const link = useRef(null);
  const latency = useRef(null);

  // History goes in once, samples are appended: no state, no re-render per sample.
  useEffect(
    () =>
      feed.subscribe((sample) => {
        link.current.getChart()?.append({ x: sample.t, y: sample.downlink }, { window: 120 });
        latency.current.getChart()?.append({ x: sample.t, y: sample.latency }, { window: 120 });
      }),
    [feed]
  );

  const events = useMemo(
    () => incidents.map(({ t, label }) => ({ type: 'line', x: t, label, theme: 'magenta' })),
    [incidents]
  );

  return (
    <section className="cyber-hud cyber-hud--grid" aria-labelledby="link">
      <h2 className="cyber-hud__label" id="link">Deep space link</h2>

      {/* The same syncGroup: point at one chart and read both */}
      <CyberLineChart
        ref={link}
        data={history.downlink}
        annotations={[{ type: 'line', y: 90, label: 'Capacity' }, ...events]}
        syncGroup={SYNC}
        interpolation="smooth"
        showArea
        animate={false}
        responsive
        ariaLabel="Downlink throughput, last two minutes"
        style={{ height: 230 }}
      />
      <CyberLineChart
        ref={latency}
        data={history.latency}
        annotations={[{ type: 'line', y: 150, label: 'Limit 150 ms', theme: 'magenta' }]}
        syncGroup={SYNC}
        theme="yellow"
        animate={false}
        responsive
        ariaLabel="Latency, last two minutes"
        style={{ height: 130 }}
      />
    </section>
  );
}`;
