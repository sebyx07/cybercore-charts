/**
 * What a chart looks like, in happy-dom: the picture that tests/options*.test.ts and
 * tests/fields.test.ts compare before and after a change.
 */

import { afterEach, beforeEach, vi } from 'vitest';

import { createChart } from '../../src/index';

import { mount, resetDocument } from './dom';

import type { ChartOptionsMap, ChartType } from '../../src/index';
import type {
  CandlestickPoint,
  DataPoint,
  DataSeries,
  DonutSegment,
  HeatmapCell,
  HeatmapDay,
  SankeyLink,
  ScatterSeries,
  TimelineLane,
  TreemapGroup,
  TreemapItem,
} from '../../src/types';

export type Options = Record<string, unknown>;

export const POINTS: DataPoint[] = [
  { x: 'Jan', y: 1200.5 },
  { x: 'Feb', y: -800.25 },
  { x: 'Mar', y: 2400.75 },
];
export const SERIES: DataSeries[] = [
  { id: 'a', name: 'Alpha', data: [...POINTS, { x: 'Apr', y: NaN }, { x: 'May', y: 900 }] },
  { id: 'b', name: 'Beta', data: POINTS.map(({ x, y }) => ({ x, y: 1500 - y / 2 })) },
];
export const NUMBERS: ScatterSeries[] = SERIES.map((series) => ({
  ...series,
  data: series.data.map(({ y }, i) => ({ x: i * 1.5, y, size: i + 1 })),
}));
export const SEGMENTS: DonutSegment[] = [
  { label: 'Direct', value: 1200.5 },
  { label: 'Search', value: 800 },
  { label: 'Social', value: 400 },
];
export const CELLS: HeatmapCell[] = ['Mon', 'Tue', 'Wed'].flatMap((x, i) =>
  ['A', 'B'].map((y, j) => ({ x, y, value: 1000.5 + ((i * 7 + j * 3) % 11) }))
);
export const DAYS: HeatmapDay[] = [1, 5, 9, 20].map((day) => ({
  date: new Date(2026, 1, day),
  value: day * 1.5,
}));
export const SESSIONS: CandlestickPoint[] = [5, 6, 7, 9, 12, 13].map((day, i) => ({
  x: new Date(2026, 0, day),
  open: 1000 + i * 7,
  high: 1040 + i * 9,
  low: 980 + i * 5,
  close: 1000 + i * 7 + (i % 2 ? -10 : 20),
  volume: 1000 * (i + 1),
}));
export const TREE: Array<TreemapGroup | TreemapItem> = [
  { label: 'Group', children: SEGMENTS.slice(0, 2) },
  { label: 'Solo', value: 900 },
];

export const FLOW: SankeyLink[] = [
  { source: 'Solar', target: 'Homes', value: 3000.5 },
  { source: 'Wind', target: 'Grid', value: 2000 },
  { source: 'Grid', target: 'Trains', value: 1500 },
  { source: 'Coal', target: 'Homes', value: 900 },
  { source: 'Coal', target: 'Grid', value: 700 },
];

export const hour = (hours: number) => new Date(2026, 2, 12, hours);
export const LANES: TimelineLane[] = [
  { label: 'API', items: [{ label: 'Errors', status: 'down', start: hour(9), end: hour(12) }] },
  { label: 'Edge', items: [{ label: 'Loss', status: 'slow', start: hour(11) }] },
];

export const DATA: { [K in ChartType]: ChartOptionsMap[K] } = {
  line: { data: SERIES },
  bar: { data: SERIES },
  donut: { data: SEGMENTS },
  gauge: { value: 40.4 },
  sparkline: { data: [3, 1, 4, 1, 5, 9.5] },
  heatmap: { data: CELLS },
  candlestick: { data: SESSIONS },
  treemap: { data: TREE },
  timeline: { data: LANES },
  sankey: { data: FLOW },
  radar: { data: SERIES },
  scatter: { data: NUMBERS },
};

export interface AnyChart {
  update(data: unknown): void;
  setOptions(options: Options): void;
  destroy(): void;
}

let now = 0;
let frameId = 0;
const frames = new Map<number, FrameRequestCallback>();

/** Runs the frames that are waiting, at a later time */
function frame(ms: number): void {
  now += ms;
  const due = [...frames.values()];
  frames.clear();
  due.forEach((run) => run(now));
}

/** The clock, the frames and the sizes that happy-dom does not have, for every test of a file */
export function stubBrowser(): void {
  beforeEach(() => {
    resetDocument();
    now = 0;
    frames.clear();
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
      frames.set(++frameId, run);
      return frameId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    // Always 0 in happy-dom: lines are drawn along their length
    vi.spyOn(SVGGeometryElement.prototype, 'getTotalLength').mockReturnValue(100);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly report: (entries: unknown[]) => void) {}
        observe() {
          now += 1000;
          this.report([{ contentRect: { width: 640, height: 320 } }]);
        }
        disconnect() {}
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

export function create(type: ChartType, el: HTMLElement, options: Options): AnyChart {
  const all = { animate: false, ...DATA[type], ...options };
  return createChart<ChartType>(type, el, all);
}

/** Markup in every state a reader can see: at rest, hovered, linked, in the entry animation */
export function look(type: ChartType, options: Options, change?: Options): string[] {
  document.body.replaceChildren();
  const el = mount(640, 320);
  const chart = create(type, el, options);
  if (change) {
    chart.setOptions(change);
  }
  const html = (root: Element) => root.outerHTML.replace(/[\w-]+-\d+-(?=\w)/g, 'id-');
  const seen = [html(el)];

  const mark = el.querySelectorAll('[data-item]')[1];
  const at = (event: string, clientX: number) =>
    mark?.dispatchEvent(new MouseEvent(event, { bubbles: true, clientX, clientY: 9 }));
  const neighbour = create(type, mount(), { ...options, ...change });
  at('mouseover', 40);
  at('mousemove', 60);
  seen.push(html(document.body));
  neighbour.destroy();

  frame(300);
  seen.push(html(el));
  chart.destroy();
  return seen;
}
