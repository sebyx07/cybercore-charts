import { code } from '../lib/snippets';

import { seeded, walk } from './samples';
import {
  BUBBLES as SERVICES,
  CANDLES,
  HEATMAP_CALENDAR,
  HEATMAP_CORRELATION,
  HEATMAP_WEEK,
  SCATTER_SINGLE,
  TREEMAP_BUNDLE,
} from './series';

import type { ChartSlug } from '../routes';

/**
 * The gallery: one chart per job people actually have. Everything a recipe
 * says about its chart is here, so the tile, the dialog and the code it
 * prints are the same chart.
 */
export interface Recipe {
  /** Also its anchor: /gallery#latency-percentiles. */
  id: string;
  title: string;
  /** One sentence: what the chart answers. */
  text: string;
  type: ChartSlug;
  /** Option that carries the data; "data" unless said otherwise. */
  dataKey?: string;
  data: unknown;
  options: Record<string, unknown>;
  /** Height in the gallery and in the printed code. */
  height: number;
  /** Two columns wide on large screens. */
  wide?: boolean;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ms = code('(value) => `${value} ms`', (value: number) => `${value} ms`);
const percent = code('(value) => `${value}%`', (value: number) => `${value}%`);
const celsius = code(
  '(value) => `${Math.round(value)} °C`',
  (value: number) => `${Math.round(value)} °C`
);
const thousands = code('(value) => `${value}k`', (value: number) => `${value}k`);

function clock(minutes: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

/** A named series over the day, one point every `every` minutes. */
function daily(id: string, name: string, every: number, values: number[]) {
  return { id, name, data: values.map((y, index) => ({ x: clock(index * every), y })) };
}

const kilobytes = code('(value) => `${value} KB`', (value: number) => `${value} KB`);

const SPECS = ['Speed', 'Payload', 'Range', 'Climb', 'Quiet'];

/** Half-hourly error rate, in percent: a regression between two deploys and its rollback. */
const ERROR_RATE = walk(seeded(37), 48, { start: 8, step: 2, min: 5, max: 12 }).map(
  (value, index) => {
    const bad = index >= 29 && index <= 34 ? [1.4, 3.1, 4.2, 4.6, 3.8, 1.6][index - 29] : 0;
    return Math.round((value / 10 + (bad ?? 0)) * 100) / 100;
  }
);

const p50 = walk(seeded(3), 24, { start: 42, step: 7, min: 30, max: 60 });
const p95 = walk(seeded(8), 24, { start: 110, step: 18, min: 80, max: 170 });
const p99 = p95.map((value, index) => value + 60 + ((index * 37) % 50) + (index === 15 ? 120 : 0));

const megawatts = code('(value) => `${value} MW`', (value: number) => `${value} MW`);
const dollars = code('(value) => `$${value}k`', (value: number) => `$${value}k`);
const flows = (rows: Array<[source: string, target: string, value: number]>) =>
  rows.map(([source, target, value]) => ({ source, target, value }));

/** A time in nanoseconds, in the unit that reads best. */
const duration = code(
  // An axis hands over numbers and names, so TypeScript wants to know which
  '(ns) => (Number(ns) < 1e3 ? `${ns} ns` : Number(ns) < 1e6 ? `${Number(ns) / 1e3} µs` : `${Number(ns) / 1e6} ms`)',
  (ns: number) => (ns < 1e3 ? `${ns} ns` : ns < 1e6 ? `${ns / 1e3} µs` : `${ns / 1e6} ms`)
);

/** Requests per second every three hours of three weeks: nights and weekends dip, a launch does not. */
const THREE_WEEKS = walk(seeded(29), 168, { start: 50, step: 8, min: 40, max: 60 }).map(
  (noise, index) => {
    const x = new Date(2026, 5, 1, index * 3);
    const day = 1 + Math.sin(((x.getHours() - 9) / 24) * 2 * Math.PI) * 0.45;
    const weekend = x.getDay() % 6 === 0 ? 0.55 : 1;
    const launch = [2.1, 3.4, 2.9, 1.9, 1.4][index - 83] ?? 1;
    return { x, y: Math.round(noise * 8 * day * weekend * launch) };
  }
);

export const RECIPES: Recipe[] = [
  {
    id: 'latency-percentiles',
    title: 'Latency percentiles',
    text: 'Is the slow tail getting worse while the median looks fine?',
    type: 'line',
    data: [
      daily('p50', 'p50', 60, p50),
      daily('p95', 'p95', 60, p95),
      daily('p99', 'p99', 60, p99),
    ],
    options: {
      interpolation: 'smooth',
      showPoints: false,
      xAxis: { ticks: 6 },
      yAxis: { formatLabel: ms },
      padding: { left: 60 },
      responsive: true,
      ariaLabel: 'API latency by percentile over one day',
    },
    height: 260,
    wide: true,
  },
  {
    id: 'reactor-temperature',
    title: 'Reactor temperature',
    text: 'One reading with limits, where every zone means something.',
    type: 'gauge',
    dataKey: 'value',
    data: 612,
    options: {
      min: 200,
      max: 900,
      label: 'Core 1',
      formatValue: celsius,
      thresholds: [
        { value: 550, theme: 'green', label: 'Safe' },
        { value: 750, theme: 'yellow', label: 'Warm' },
        { value: 900, theme: 'magenta', label: 'Hot' },
      ],
      thickness: 16,
      showTicks: false,
      showMinMax: false,
      responsive: true,
      ariaLabel: 'Core 1 temperature',
    },
    height: 260,
  },
  {
    id: 'storage-by-class',
    title: 'Storage by class',
    text: 'What fills the bucket, with the total in the middle.',
    type: 'donut',
    data: [
      { label: 'Backups', value: 412 },
      { label: 'Media', value: 268 },
      { label: 'Logs', value: 154 },
      { label: 'Other', value: 61 },
    ],
    options: {
      innerRadius: 0.7,
      showLabels: false,
      legend: { show: true, position: 'bottom' },
      centerText: '895',
      centerSubtext: 'TB used',
      responsive: true,
      ariaLabel: 'Storage by class, in terabytes',
    },
    height: 260,
  },
  {
    id: 'incident-review',
    title: 'Incident review',
    text: 'What broke, who noticed, and how long until it was over, on one axis.',
    type: 'timeline',
    data: [
      {
        label: 'Impact',
        items: [
          {
            label: 'Checkout errors',
            status: 'impact',
            start: '2026-05-06T14:08',
            end: '2026-05-06T15:26',
          },
          {
            label: 'Slow search',
            status: 'partial',
            start: '2026-05-06T14:40',
            end: '2026-05-06T15:50',
          },
        ],
      },
      {
        label: 'Signals',
        items: [
          { label: 'Alert', status: 'signal', start: '2026-05-06T14:12', end: '2026-05-06T14:12' },
          {
            label: 'First ticket',
            status: 'signal',
            start: '2026-05-06T14:31',
            end: '2026-05-06T14:31',
          },
        ],
      },
      {
        label: 'Response',
        items: [
          { label: 'Triage', status: 'work', start: '2026-05-06T14:15', end: '2026-05-06T14:42' },
          { label: 'Rollback', status: 'work', start: '2026-05-06T14:46', end: '2026-05-06T15:22' },
          { label: 'Backfill', status: 'work', start: '2026-05-06T15:30' },
        ],
      },
      {
        label: 'Status page',
        items: [
          {
            label: 'Investigating',
            status: 'comms',
            start: '2026-05-06T14:25',
            end: '2026-05-06T14:58',
          },
          {
            label: 'Fix in progress',
            status: 'comms',
            start: '2026-05-06T14:58',
            end: '2026-05-06T15:40',
          },
        ],
      },
    ],
    options: {
      now: '2026-05-06T16:10',
      statuses: {
        impact: { label: 'Outage', theme: 'magenta' },
        partial: { label: 'Degraded', color: 'var(--cyber-amber-500, #ffb000)' },
        signal: { label: 'Signal', theme: 'yellow' },
        work: { label: 'Work', theme: 'cyan' },
        comms: { label: 'Updates', color: 'var(--cyber-violet-500, #a35cff)' },
      },
      annotations: [{ type: 'line', x: '2026-05-06T14:06', label: 'Deploy 7f3a', theme: 'green' }],
      responsive: true,
      ariaLabel: 'Checkout incident on 6 May 2026: impact, signals, response and updates',
    },
    height: 340,
    wide: true,
  },
  {
    id: 'power-flow',
    title: 'Where the power goes',
    text: 'From the plants through the grid to the people who use it, losses included.',
    type: 'sankey',
    data: {
      nodes: [
        { id: 'Solar', theme: 'yellow' },
        { id: 'Wind', theme: 'cyan' },
        { id: 'Gas', color: 'var(--cyber-amber-500, #ffb000)' },
        { id: 'Grid', theme: 'magenta' },
        { id: 'Battery', theme: 'green' },
      ],
      links: flows([
        ['Solar', 'Grid', 310],
        ['Solar', 'Battery', 90],
        ['Wind', 'Grid', 260],
        ['Gas', 'Grid', 140],
        ['Battery', 'Homes', 80],
        ['Battery', 'Losses', 10],
        ['Grid', 'Homes', 330],
        ['Grid', 'Industry', 290],
        ['Grid', 'Transport', 52],
        ['Grid', 'Losses', 38],
      ]),
    },
    options: {
      formatValue: megawatts,
      responsive: true,
      ariaLabel: 'Power from source to use, in megawatts',
    },
    height: 300,
    wide: true,
  },
  {
    id: 'protocol-rollout',
    title: 'Protocol rollout',
    text: 'How fast does the new version replace the old one, whatever the traffic does?',
    type: 'line',
    data: [
      { id: 'h1', name: 'HTTP/1.1', values: [61, 55, 48, 44, 37, 30, 27, 22, 19, 15, 12, 10] },
      { id: 'h2', name: 'HTTP/2', values: [34, 41, 46, 52, 58, 57, 60, 58, 55, 57, 52, 49] },
      { id: 'h3', name: 'HTTP/3', values: [0, 2, 5, 8, 14, 23, 29, 41, 52, 64, 79, 93] },
    ].map(({ id, name, values }) => ({
      id,
      name,
      data: values.map((y, index) => ({ x: MONTHS[index], y })),
    })),
    options: {
      stacked: 'percent',
      showPoints: false,
      areaOpacity: 0.3,
      responsive: true,
      ariaLabel: 'Requests by HTTP version over a year, in billions and as shares',
    },
    height: 280,
  },
  {
    id: 'latency-ladder',
    title: 'Latency ladder',
    text: 'From a cache hit to a round trip across the ocean: eight powers of ten on one axis.',
    type: 'bar',
    data: [
      { x: 'L1 cache', y: 1 },
      { x: 'RAM', y: 100 },
      { x: 'NVMe read', y: 16_000 },
      { x: 'LAN trip', y: 500_000 },
      { x: 'Disk seek', y: 2_000_000 },
      { x: 'Atlantic', y: 150_000_000 },
    ],
    options: {
      orientation: 'horizontal',
      showValues: true,
      xAxis: { scale: 'log', ticks: 3, formatLabel: duration },
      responsive: true,
      ariaLabel:
        'Typical latencies from a cache hit to a transatlantic round trip, on a logarithmic scale',
    },
    height: 280,
  },
  {
    id: 'three-weeks-of-traffic',
    title: 'Three weeks of traffic',
    text: 'What happened on launch day? Drag across the peak to look closer, double-click to go back.',
    type: 'line',
    data: THREE_WEEKS,
    options: {
      zoom: true,
      pointRadius: 1.5,
      xAxis: { ticks: 6 },
      annotations: [
        { type: 'line', x: new Date(2026, 5, 11, 9), label: 'Launch', theme: 'magenta' },
      ],
      responsive: true,
      ariaLabel: 'Requests per second over the first three weeks of June 2026',
    },
    height: 280,
    wide: true,
  },
  {
    id: 'deploy-calendar',
    title: 'Deploys per day',
    text: 'Half a year at a glance: busy weeks, quiet weekends, and the days nothing shipped.',
    type: 'heatmap',
    data: HEATMAP_CALENDAR,
    options: {
      theme: 'green',
      weekStart: 1,
      responsive: true,
      ariaLabel: 'Deploys per day, January to June 2026',
    },
    height: 230,
    wide: true,
  },
  {
    id: 'metric-correlation',
    title: 'What moves together',
    text: 'Correlation between metrics, with a neutral middle at zero.',
    type: 'heatmap',
    data: HEATMAP_CORRELATION,
    options: {
      scale: 'diverging',
      min: -1,
      max: 1,
      showValues: true,
      legend: { show: false },
      responsive: true,
      ariaLabel: 'Correlation between service metrics',
    },
    height: 260,
  },
  {
    id: 'incidents-by-severity',
    title: 'Incidents by severity',
    text: 'Stacked, because the total matters as much as the parts.',
    type: 'bar',
    data: [
      { id: 'sev1', name: 'SEV 1', values: [2, 1, 0, 3, 1, 0] },
      { id: 'sev2', name: 'SEV 2', values: [5, 7, 4, 6, 3, 2] },
      { id: 'sev3', name: 'SEV 3', values: [11, 9, 13, 8, 10, 7] },
    ].map(({ id, name, values }) => ({
      id,
      name,
      data: values.map((y, index) => ({ x: MONTHS[index + 5] ?? '', y })),
    })),
    options: {
      groupMode: 'stacked',
      responsive: true,
      ariaLabel: 'Incidents per month by severity',
    },
    height: 260,
  },
  {
    id: 'model-comparison',
    title: 'Two drones compared',
    text: 'Specs with different units, each on its own scale.',
    type: 'radar',
    data: [
      { id: 'kestrel', name: 'Kestrel', values: [42, 9.5, 31, 18, 7] },
      { id: 'heron', name: 'Heron', values: [27, 18, 64, 11, 9] },
    ].map(({ id, name, values }) => ({
      id,
      name,
      data: values.map((y, index) => ({ x: SPECS[index] ?? '', y })),
    })),
    options: {
      axes: [
        { name: 'Speed', max: 50 },
        { name: 'Payload', max: 20 },
        { name: 'Range', max: 80 },
        { name: 'Climb', max: 20 },
        { name: 'Quiet', max: 10 },
      ],
      gridShape: 'circle',
      levels: 4,
      responsive: true,
      ariaLabel: 'Two drones by speed, payload, range, climb and noise',
    },
    height: 280,
  },
  {
    id: 'service-map',
    title: 'Traffic against availability',
    text: 'Every service as a bubble, sized by the team that carries its pager.',
    type: 'scatter',
    data: SERVICES,
    options: {
      theme: 'magenta',
      sizeLabel: 'Engineers',
      maxRadius: 26,
      xAxis: { label: 'Requests, k/s' },
      yAxis: { label: 'Availability, %', min: 99, max: 100.2 },
      responsive: true,
      ariaLabel: 'Services by traffic, availability and team size',
    },
    height: 280,
  },
  {
    id: 'request-waterfall',
    title: 'Request waterfall',
    text: 'Where do the 412 milliseconds of a page load go, and what waits for what?',
    type: 'timeline',
    data: (
      [
        ['GET /orders', 'app', 0, 412],
        ['authorize', 'app', 4, 31],
        ['session', 'cache', 8, 19],
        ['load orders', 'app', 34, 228],
        ['SELECT orders', 'database', 38, 121],
        ['SELECT items', 'database', 124, 219],
        ['exchange rate', 'remote', 60, 302],
        ['render', 'app', 306, 398],
      ] as const
    ).map(([label, status, start, end]) => ({
      label,
      items: [{ label: `${end - start} ms`, status, start, end }],
    })),
    options: {
      formatValue: ms,
      statuses: {
        app: { label: 'App', theme: 'cyan' },
        cache: { label: 'Cache', theme: 'green' },
        database: { label: 'Database', color: 'var(--cyber-violet-500, #a35cff)' },
        remote: { label: 'Remote call', theme: 'magenta' },
      },
      responsive: true,
      ariaLabel: 'Spans of one request to the orders page, in milliseconds',
    },
    height: 320,
    wide: true,
  },
  {
    id: 'price-history',
    title: 'Price and volume',
    text: 'Two months of sessions, weekends left out because the dates say so.',
    type: 'candlestick',
    data: CANDLES,
    options: {
      responsive: true,
      ariaLabel: 'Energy credit price, March and April 2026',
    },
    height: 280,
    wide: true,
  },
  {
    id: 'deploy-regression',
    title: 'The deploy that did it',
    text: 'Error rate with the deploys on it, the limit above it, and the answer in between.',
    type: 'line',
    data: ERROR_RATE.map((y, index) => ({ x: clock(index * 30), y })),
    options: {
      annotations: [
        { type: 'line', y: 2, label: 'SLO limit', theme: 'magenta' },
        { type: 'line', x: '08:00', label: 'v4.1' },
        { type: 'line', x: '14:30', label: 'v4.2' },
        { type: 'band', x: ['14:30', '17:00'], label: 'Rolled back', theme: 'magenta' },
      ],
      showArea: true,
      showPoints: false,
      xAxis: { ticks: 6, showGrid: false },
      yAxis: { min: 0, max: 6, formatLabel: percent },
      responsive: true,
      ariaLabel: 'Error rate over one day with two deploys',
    },
    height: 260,
    wide: true,
  },
  {
    id: 'quota-ring',
    title: 'Quota ring',
    text: 'Used against free: two segments, a thin ring and the number that matters.',
    type: 'donut',
    data: [
      { label: 'Used', value: 73, theme: 'green' },
      { label: 'Free', value: 27, color: 'var(--color-border-strong)' },
    ],
    options: {
      innerRadius: 0.84,
      segmentGap: 4,
      showLabels: false,
      legend: { show: false },
      centerText: '73%',
      centerSubtext: 'of 500 GB',
      responsive: true,
      ariaLabel: 'Storage quota',
    },
    height: 260,
  },
  {
    id: 'battery-window',
    title: 'Battery on one charge',
    text: 'An area that empties, with the range you want to stay in.',
    type: 'line',
    data: [100, 97, 93, 86, 78, 71, 66, 58, 49, 41, 32, 21, 14].map((y, x) => ({ x, y })),
    options: {
      theme: 'green',
      showArea: true,
      areaOpacity: 0.35,
      interpolation: 'smooth',
      showPoints: false,
      annotations: [{ type: 'band', y: [20, 80], label: 'Healthy range', theme: 'green' }],
      xAxis: { formatLabel: code('(hour) => `${hour}h`', (hour: number) => `${hour}h`), ticks: 4 },
      yAxis: { min: 0, max: 100, formatLabel: percent },
      responsive: true,
      ariaLabel: 'Battery level over twelve hours',
    },
    height: 260,
  },
  {
    id: 'build-minutes',
    title: 'Build minutes by pipeline',
    text: 'Long names, so the bars lie down and the values sit at their ends.',
    type: 'bar',
    data: [
      { x: 'e2e-tests', y: 38 },
      { x: 'docker-image', y: 21 },
      { x: 'unit-tests', y: 14 },
      { x: 'type-check', y: 6 },
      { x: 'lint', y: 3 },
    ],
    options: {
      orientation: 'horizontal',
      showValues: true,
      theme: 'green',
      padding: { left: 96, right: 36 },
      yAxis: { showGrid: false },
      responsive: true,
      ariaLabel: 'Build minutes by pipeline',
    },
    height: 260,
  },
  {
    id: 'payload-latency',
    title: 'Does size cost time?',
    text: 'One dot per request, with the trend the eye would draw.',
    type: 'scatter',
    data: SCATTER_SINGLE,
    options: {
      showTrendLine: true,
      pointRadius: 3.5,
      xAxis: { label: 'KB', ticks: 4 },
      yAxis: { label: 'ms' },
      responsive: true,
      ariaLabel: 'Response time against payload size',
    },
    height: 260,
  },
  {
    id: 'bundle-size',
    title: 'What is in the bundle',
    text: 'Modules by size, grouped by where they come from.',
    type: 'treemap',
    data: TREEMAP_BUNDLE,
    options: {
      formatValue: kilobytes,
      responsive: true,
      ariaLabel: 'Bundle size by module, in kilobytes',
    },
    height: 280,
    wide: true,
  },
  {
    id: 'sign-up-paths',
    title: 'Where people drop out',
    text: 'Every step of a sign-up, with the ones who have to go back.',
    type: 'sankey',
    data: flows([
      ['Ad', 'Landing', 520],
      ['Search', 'Landing', 380],
      ['Landing', 'Sign up', 430],
      ['Landing', 'Leave', 470],
      ['Sign up', 'Verify', 400],
      ['Sign up', 'Leave', 75],
      ['Verify', 'Sign up', 45],
      ['Verify', 'Active', 325],
      ['Verify', 'Leave', 30],
    ]),
    options: {
      linkColor: 'target',
      responsive: true,
      ariaLabel: 'Steps of a sign-up, from first visit to active account',
    },
    height: 300,
    wide: true,
  },
  {
    id: 'cloud-bill',
    title: 'Who spends the cloud bill',
    text: 'Teams at the top, what they pay for at the bottom.',
    type: 'sankey',
    data: flows([
      ['Web', 'Compute', 18],
      ['Web', 'Storage', 6],
      ['Data', 'Compute', 24],
      ['Data', 'Storage', 19],
      ['Data', 'AI', 12],
      ['Mobile', 'Compute', 7],
      ['Mobile', 'AI', 9],
      ['Compute', 'Spot', 21],
      ['Compute', 'Reserved', 28],
      ['Storage', 'Hot', 14],
      ['Storage', 'Cold', 11],
    ]),
    options: {
      orientation: 'vertical',
      formatValue: dollars,
      responsive: true,
      ariaLabel: 'Monthly cloud bill by team and service, in thousands of dollars',
    },
    height: 360,
  },
  {
    id: 'on-call-rota',
    title: 'On-call rota',
    text: 'Who holds the pager this week, who is next, and where nobody does.',
    type: 'timeline',
    data: [
      {
        label: 'Primary',
        items: [
          { label: 'Mara', status: 'Mara', start: '2026-06-01', end: '2026-06-04' },
          { label: 'Idris', status: 'Idris', start: '2026-06-04', end: '2026-06-08' },
          { label: 'Yuki', status: 'Yuki', start: '2026-06-08', end: '2026-06-11' },
          { label: 'Mara', status: 'Mara', start: '2026-06-11', end: '2026-06-15' },
        ],
      },
      {
        label: 'Backup',
        items: [
          { label: 'Yuki', status: 'Yuki', start: '2026-06-01', end: '2026-06-04' },
          { label: 'Mara', status: 'Mara', start: '2026-06-04', end: '2026-06-08' },
          { label: 'Idris', status: 'Idris', start: '2026-06-09', end: '2026-06-15' },
        ],
      },
    ],
    options: {
      now: '2026-06-05',
      borderRadius: 6,
      barHeight: 32,
      annotations: [{ type: 'band', x: ['2026-06-08', '2026-06-09'], label: 'No backup' }],
      responsive: true,
      ariaLabel: 'On-call shifts, 1 to 14 June 2026',
    },
    height: 220,
  },
  {
    id: 'quarterly-net',
    title: 'Net change per month',
    text: 'Gains and losses around zero, on an axis that starts where zero is.',
    type: 'bar',
    data: [12, 18, -7, 9, -14, 4, 22, 27, -3, 15, 19, 31].map((y, index) => ({
      x: MONTHS[index] ?? '',
      y,
      ...(y < 0 ? { color: 'var(--cyber-magenta-500)' } : {}),
    })),
    options: {
      yAxis: { formatLabel: thousands },
      responsive: true,
      ariaLabel: 'Net change in accounts per month, in thousands',
    },
    height: 260,
    wide: true,
  },
  {
    id: 'speedometer',
    title: 'Half-circle speedometer',
    text: 'A sweep from nine to three o’clock for wide, short spaces.',
    type: 'gauge',
    dataKey: 'value',
    data: 68,
    options: {
      startAngle: -90,
      endAngle: 90,
      theme: 'magenta',
      thickness: 24,
      showTicks: false,
      formatValue: percent,
      label: 'Link quality',
      responsive: true,
      ariaLabel: 'Link quality',
    },
    height: 260,
  },
  {
    id: 'replica-count',
    title: 'Replica count',
    text: 'Values that hold and then jump: a step line, not a slope that never happened.',
    type: 'line',
    data: [
      [0, 3],
      [6, 3],
      [7, 6],
      [9, 12],
      [12, 9],
      [14, 14],
      [18, 8],
      [22, 4],
      [24, 4],
    ].map(([hour, y]) => ({ x: hour, y })),
    options: {
      interpolation: 'stepAfter',
      theme: 'yellow',
      showArea: true,
      areaOpacity: 0.15,
      pointRadius: 3,
      xAxis: { formatLabel: code('(hour) => `${hour}h`', (hour: number) => `${hour}h`) },
      responsive: true,
      ariaLabel: 'API replicas over one day',
    },
    height: 260,
  },
  {
    id: 'spend-against-plan',
    title: 'Spend against plan',
    text: 'Grouped bars where the pair is the point, and the ceiling nobody may cross.',
    type: 'bar',
    data: [
      { id: 'plan', name: 'Plan', values: [40, 42, 44, 46, 48, 50] },
      { id: 'spend', name: 'Spend', values: [38, 45, 43, 51, 56, 49] },
    ].map(({ id, name, values }) => ({
      id,
      name,
      data: values.map((y, index) => ({ x: MONTHS[index] ?? '', y })),
    })),
    options: {
      annotations: [{ type: 'line', y: 60, label: 'Ceiling', theme: 'magenta' }],
      yAxis: { max: 80, ticks: 4, formatLabel: thousands },
      responsive: true,
      ariaLabel: 'Monthly spend against plan, in thousands',
    },
    height: 260,
  },
  {
    id: 'table-cell-trend',
    title: 'Trend for a table cell',
    text: 'Word-sized: no axes, the range marked, the last value called out.',
    type: 'sparkline',
    data: walk(seeded(19), 40, { start: 52, step: 16 }),
    options: {
      width: 260,
      height: 72,
      showArea: true,
      showMinMax: true,
      interpolation: 'smooth',
      ariaLabel: 'Requests per minute, last 40 minutes',
    },
    height: 260,
  },
  {
    id: 'busy-hours',
    title: 'When is it busy?',
    text: 'Load by weekday and hour. The pattern is there before you read a single number.',
    type: 'heatmap',
    data: HEATMAP_WEEK,
    options: {
      theme: 'yellow',
      min: 0,
      max: 100,
      formatValue: percent,
      responsive: true,
      ariaLabel: 'Load by weekday and hour, percent',
    },
    height: 260,
    wide: true,
  },
];
