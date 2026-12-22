import { seeded, walk } from './samples';

import type {
  CandlestickPoint,
  ChartAnnotation,
  DataPoint,
  DataSeries,
  HeatmapCell,
  HeatmapDay,
  ScatterPoint,
  ScatterSeries,
  TreemapGroup,
  TreemapItem,
} from '@cybercore-charts/types';

/** Sample data for the radar, scatter, heatmap, candlestick and treemap charts. All seeded. */

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ---------------------------------------------------------------- Radar

const SUBSYSTEMS = ['Shields', 'Reactor', 'Comms', 'Sensors', 'Thrust', 'Life support'];

function onAxes(values: number[]): DataPoint[] {
  return SUBSYSTEMS.map((x, index) => ({ x, y: values[index] ?? 0 }));
}

export const RADAR_SINGLE: DataPoint[] = onAxes([82, 64, 91, 73, 58, 96]);

export const RADAR_SERIES: DataSeries[] = [
  { id: 'now', name: 'Now', data: onAxes([82, 64, 91, 73, 58, 96]) },
  { id: 'launch', name: 'At launch', data: onAxes([95, 88, 72, 90, 94, 98]) },
];

// -------------------------------------------------------------- Scatter

/** Response time against payload: slower with size, with noise. */
export const SCATTER_SINGLE: ScatterPoint[] = (() => {
  const random = seeded(17);
  return Array.from({ length: 48 }, () => {
    const x = Math.round(20 + random() * 460);
    return { x, y: Math.round(28 + x * 0.21 + (random() - 0.5) * 46) };
  });
})();

function cluster(seed: number, x: number, y: number, spread: number, count = 22): ScatterPoint[] {
  const random = seeded(seed);
  const offset = () => (random() + random() - 1) * spread;
  return Array.from({ length: count }, () => ({
    x: Math.round((x + offset()) * 10) / 10,
    y: Math.round((y + offset()) * 10) / 10,
  }));
}

export const SCATTER_SERIES: ScatterSeries[] = [
  { id: 'edge', name: 'Edge', data: cluster(3, 30, 24, 22) },
  { id: 'core', name: 'Core', data: cluster(5, 62, 58, 26) },
  { id: 'batch', name: 'Batch', data: cluster(9, 84, 22, 18) },
];

/** Services by requests, error budget and team size. */
export const BUBBLES: ScatterPoint[] = [
  { label: 'auth', x: 12, y: 99.95, size: 6 },
  { label: 'search', x: 34, y: 99.71, size: 14 },
  { label: 'billing', x: 8, y: 99.99, size: 9 },
  { label: 'media', x: 58, y: 99.42, size: 22 },
  { label: 'feed', x: 71, y: 99.63, size: 31 },
  { label: 'mail', x: 22, y: 99.82, size: 4 },
  { label: 'maps', x: 46, y: 99.88, size: 11 },
];

// -------------------------------------------------------------- Heatmap

/** Load by weekday and hour: office hours busy, nights and weekends quiet. */
export const HEATMAP_WEEK: HeatmapCell[] = (() => {
  const random = seeded(29);
  return DAYS.flatMap((day, row) =>
    Array.from({ length: 12 }, (_, slot) => {
      const hour = slot * 2;
      const office = Math.max(0, 1 - Math.abs(hour - 13) / 9);
      const weekend = row > 4 ? 0.45 : 1;
      return {
        x: `${String(hour).padStart(2, '0')}h`,
        y: day,
        value: Math.round((12 + office * 74 * weekend + random() * 14) * 10) / 10,
      };
    })
  );
})();

const METRICS = ['CPU', 'Memory', 'Latency', 'Errors', 'Traffic'];

/** Correlation between metrics, from -1 to 1. */
export const HEATMAP_CORRELATION: HeatmapCell[] = [
  [1, 0.72, 0.58, 0.31, 0.86],
  [0.72, 1, 0.44, 0.18, 0.61],
  [0.58, 0.44, 1, 0.77, -0.35],
  [0.31, 0.18, 0.77, 1, -0.52],
  [0.86, 0.61, -0.35, -0.52, 1],
].flatMap((row, y) => row.map((value, x) => ({ x: METRICS[x] ?? '', y: METRICS[y] ?? '', value })));

/** Deploys per day, first of January to the end of June 2026. */
export const HEATMAP_CALENDAR: HeatmapDay[] = (() => {
  const random = seeded(41);
  return Array.from({ length: 181 }, (_, index) => {
    const date = new Date(2026, 0, 1 + index);
    const weekend = date.getDay() % 6 === 0;
    const busy = random() * (weekend ? 3 : 11);
    return { date, value: busy < 1.2 ? 0 : Math.round(busy) };
  });
})();

// ---------------------------------------------------------- Candlestick

/** Weekday sessions of a made-up energy credit, from the second of March 2026. */
export const CANDLES: CandlestickPoint[] = (() => {
  const random = seeded(53);
  const sessions: CandlestickPoint[] = [];
  let close = 184;
  for (let index = 0; sessions.length < 42; index += 1) {
    const x = new Date(2026, 2, 2 + index);
    if (x.getDay() % 6 === 0) {
      continue;
    }
    const open = close + (random() - 0.5) * 3;
    close = Math.max(120, open + (random() - 0.46) * 13);
    const high = Math.max(open, close) + random() * 5;
    const low = Math.min(open, close) - random() * 5;
    const volume = Math.round(40 + Math.abs(close - open) * 9 + random() * 40);
    const [o, h, l, c] = [open, high, low, close].map((value) => Math.round(value * 100) / 100);
    sessions.push({ x, open: o ?? 0, high: h ?? 0, low: l ?? 0, close: c ?? 0, volume });
  }
  return sessions;
})();

// -------------------------------------------------------------- Treemap

/** What a web app ships, in kilobytes. */
export const TREEMAP_BUNDLE: TreemapGroup[] = [
  {
    label: 'App',
    children: [
      { label: 'dashboard', value: 84 },
      { label: 'editor', value: 61 },
      { label: 'settings', value: 22 },
      { label: 'auth', value: 14 },
    ],
  },
  {
    label: 'Vendor',
    children: [
      { label: 'react-dom', value: 118 },
      { label: 'router', value: 37 },
      { label: 'date-fns', value: 19 },
    ],
  },
  {
    label: 'Assets',
    children: [
      { label: 'fonts', value: 72 },
      { label: 'icons', value: 28 },
    ],
  },
];

export const TREEMAP_FLAT: TreemapItem[] = [
  { label: 'Compute', value: 412 },
  { label: 'Storage', value: 268 },
  { label: 'Network', value: 154 },
  { label: 'Database', value: 131 },
  { label: 'Observability', value: 61 },
  { label: 'Backups', value: 34 },
];

// ---------------------------------------------------------- Annotations

/** For the line playground: a limit, a target range and one event. */
export const LINE_ANNOTATIONS: ChartAnnotation[] = [
  { type: 'line', y: 75, label: 'Limit', theme: 'magenta' },
  { type: 'band', y: [30, 55], label: 'Target range', theme: 'green' },
  { type: 'point', x: '18:00', y: 82, label: 'Peak' },
];

export const BAR_ANNOTATIONS: ChartAnnotation[] = [
  { type: 'line', y: 50, label: 'Capacity', theme: 'magenta' },
];

/** Latency with a spike, for the annotated recipe. */
export const SPIKE: number[] = walk(seeded(61), 48, { start: 90, step: 9, min: 70, max: 130 }).map(
  (value, index) => (index > 29 && index < 35 ? value + 120 - Math.abs(32 - index) * 34 : value)
);
