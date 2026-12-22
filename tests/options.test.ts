// @vitest-environment happy-dom
/**
 * Every documented option, data field, event and method does something, at
 * creation and through setOptions(). The tables are typed by src/types.ts: an
 * option without a row does not compile, and a row whose option changes nothing
 * fails. What does not apply to a chart is listed with the reason, and fails as
 * soon as it does apply.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createChart } from '../src/index';

import { mount, resetDocument } from './helpers/dom';

import type { ChartInstanceMap, ChartOptionsMap, ChartType } from '../src/index';
import type {
  AnimationConfig,
  AxisConfig,
  CandlestickPoint,
  ChartEventType,
  ChartInstance,
  ChartPadding,
  DataPoint,
  DataSeries,
  DonutSegment,
  GaugeThreshold,
  GlowConfig,
  HeatmapCell,
  HeatmapDay,
  LegendConfig,
  RadarAxis,
  ScatterSeries,
  TooltipConfig,
  TreemapGroup,
  TreemapItem,
} from '../src/types';

// ============================================================================
// Tables
// ============================================================================

type Options = Record<string, unknown>;

interface Applies {
  /** Options that must change the picture … */
  set: Options;
  /** … of a chart that has these */
  on?: Options;
  /** Seen in the entry animation only, which new data plays again */
  replay?: true;
}

/** A row, or the reason why the option does not apply */
type Row = Applies | { not: string; set?: Options; on?: Options };

/** Options that are objects of options */
interface Nested {
  padding: ChartPadding;
  animation: AnimationConfig;
  tooltip: TooltipConfig;
  legend: LegendConfig;
  xAxis: AxisConfig;
  yAxis: AxisConfig;
}

/** What a user can write: `width`, `xAxis.min`, and `glow` as well as `glow.blur` */
type Paths<T> = {
  [K in keyof T & string]-?: K extends keyof Nested
    ? `${K}.${keyof Nested[K] & string}`
    : K extends 'glow'
      ? K | ([Extract<T[K], object>] extends [never] ? never : `glow.${keyof GlowConfig}`)
      : K;
}[keyof T & string];

type Table<T extends ChartType> = Record<Paths<ChartOptionsMap[T]>, Row>;

/** `row('xAxis.min', -5)` sets `{ xAxis: { min: -5 } }` */
function row(path: string, value: unknown, on?: Options): Applies {
  const [name, key] = path.split('.');
  return { set: { [name]: key ? { [key]: value } : value }, on };
}

const played = (set: AnimationConfig): Applies => ({
  set: { animation: set },
  on: { animate: true },
  replay: true,
});

const POINTS: DataPoint[] = [
  { x: 'Jan', y: 1200.5 },
  { x: 'Feb', y: -800.25 },
  { x: 'Mar', y: 2400.75 },
];
const SERIES: DataSeries[] = [
  { id: 'a', name: 'Alpha', data: [...POINTS, { x: 'Apr', y: NaN }, { x: 'May', y: 900 }] },
  { id: 'b', name: 'Beta', data: POINTS.map(({ x, y }) => ({ x, y: 1500 - y / 2 })) },
];
const NUMBERS: ScatterSeries[] = SERIES.map((series) => ({
  ...series,
  data: series.data.map(({ y }, i) => ({ x: i * 1.5, y, size: i + 1 })),
}));
const SEGMENTS: DonutSegment[] = [
  { label: 'Direct', value: 1200.5 },
  { label: 'Search', value: 800 },
  { label: 'Social', value: 400 },
];
const CELLS: HeatmapCell[] = ['Mon', 'Tue', 'Wed'].flatMap((x, i) =>
  ['A', 'B'].map((y, j) => ({ x, y, value: 1000.5 + ((i * 7 + j * 3) % 11) }))
);
const DAYS: HeatmapDay[] = [1, 5, 9, 20].map((day) => ({
  date: new Date(2026, 1, day),
  value: day * 1.5,
}));
const SESSIONS: CandlestickPoint[] = [5, 6, 7, 9, 12, 13].map((day, i) => ({
  x: new Date(2026, 0, day),
  open: 1000 + i * 7,
  high: 1040 + i * 9,
  low: 980 + i * 5,
  close: 1000 + i * 7 + (i % 2 ? -10 : 20),
  volume: 1000 * (i + 1),
}));
const TREE: Array<TreemapGroup | TreemapItem> = [
  { label: 'Group', children: SEGMENTS.slice(0, 2) },
  { label: 'Solo', value: 900 },
];

const DATA: { [K in ChartType]: ChartOptionsMap[K] } = {
  line: { data: SERIES },
  bar: { data: SERIES },
  donut: { data: SEGMENTS },
  gauge: { value: 40.4 },
  sparkline: { data: [3, 1, 4, 1, 5, 9.5] },
  heatmap: { data: CELLS },
  candlestick: { data: SESSIONS },
  treemap: { data: TREE },
  radar: { data: SERIES },
  scatter: { data: NUMBERS },
};

const base = {
  width: row('width', 520),
  height: row('height', 380),
  'padding.top': row('padding.top', 70),
  'padding.right': row('padding.right', 70),
  'padding.bottom': row('padding.bottom', 70),
  'padding.left': row('padding.left', 90),
  theme: row('theme', 'green'),
  animate: { set: { animate: true }, replay: true },
  'animation.enabled': played({ enabled: false }),
  'animation.duration': played({ duration: 4321 }),
  'animation.easing': played({ easing: 'linear' }),
  'animation.delay': played({ delay: 77 }),
  'animation.stagger': played({ stagger: 3 }),
  'tooltip.enabled': row('tooltip.enabled', false),
  'tooltip.formatter': row('tooltip.formatter', () => 'custom'),
  'tooltip.followCursor': row('tooltip.followCursor', true),
  glow: row('glow', false),
  'glow.enabled': row('glow.enabled', false),
  'glow.intensity': row('glow.intensity', 0.2),
  'glow.blur': row('glow.blur', 9),
  'glow.useThemeColor': row('glow.useThemeColor', true),
  scanlines: row('scanlines', true),
  classPrefix: row('classPrefix', 'my-chart'),
  responsive: row('responsive', true),
  ariaLabel: row('ariaLabel', 'Named'),
  description: row('description', 'Described'),
  dataTable: row('dataTable', false),
  keyboard: row('keyboard', false),
  locale: row('locale', 'de-DE'),
} satisfies Record<string, Row>;

const legend = (position: LegendConfig['position'], align: LegendConfig['align']) => ({
  'legend.show': row('legend.show', false),
  'legend.position': row('legend.position', position),
  'legend.align': row('legend.align', align),
});

const formatLabel = (value: number | string) => `<${value}>`;

/** An axis of quantities */
const valueAxis = <T extends 'xAxis' | 'yAxis'>(axis: T) =>
  ({
    [`${axis}.show`]: row(`${axis}.show`, false),
    [`${axis}.showGrid`]: row(`${axis}.showGrid`, false),
    [`${axis}.showLabels`]: row(`${axis}.showLabels`, false),
    [`${axis}.min`]: row(`${axis}.min`, -1500),
    [`${axis}.max`]: row(`${axis}.max`, 4000),
    [`${axis}.ticks`]: row(`${axis}.ticks`, 2),
    [`${axis}.formatLabel`]: row(`${axis}.formatLabel`, formatLabel),
    [`${axis}.label`]: row(`${axis}.label`, 'Name'),
  }) as Record<`${T}.${keyof AxisConfig}`, Applies>;

const noRange = 'a category axis has no range: its categories come from the data';
const ownRange = 'the range of the colour scale is `min` and `max` of the chart';

const TABLES: { [K in ChartType]: Table<K> } = {
  line: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('xAxis'),
    ...valueAxis('yAxis'),
    'xAxis.min': row('xAxis.min', 1, { data: NUMBERS }),
    'xAxis.max': row('xAxis.max', 9, { data: NUMBERS }),
    data: row('data', POINTS),
    showArea: row('showArea', true),
    areaOpacity: row('areaOpacity', 0.7, { showArea: true }),
    showPoints: row('showPoints', false),
    pointRadius: row('pointRadius', 7),
    lineWidth: row('lineWidth', 5),
    interpolation: row('interpolation', 'smooth'),
    connectNulls: row('connectNulls', true),
    maxPoints: row('maxPoints', 2),
    simplifyTolerance: row('simplifyTolerance', 500, { maxPoints: 3 }),
    annotations: row('annotations', [{ type: 'line', y: 1000, label: 'Limit' }]),
    syncGroup: row('syncGroup', 'group'),
  },
  bar: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('yAxis'),
    ...valueAxis('xAxis'),
    'xAxis.showGrid': row('xAxis.showGrid', true),
    'xAxis.min': row('xAxis.min', -1500, { orientation: 'horizontal' }),
    'xAxis.max': row('xAxis.max', 4000, { orientation: 'horizontal' }),
    data: row('data', POINTS),
    orientation: row('orientation', 'horizontal'),
    groupMode: row('groupMode', 'stacked'),
    borderRadius: row('borderRadius', 9),
    barGap: row('barGap', 0.5),
    groupGap: row('groupGap', 0.6),
    showValues: row('showValues', true),
    valuePosition: row('valuePosition', 'inside', { showValues: true }),
    annotations: row('annotations', [{ type: 'line', y: 1000, label: 'Limit' }]),
    syncGroup: row('syncGroup', 'group'),
  },
  donut: {
    ...base,
    ...legend('bottom', 'start'),
    data: row('data', SEGMENTS.slice(1)),
    innerRadius: row('innerRadius', 0.3),
    segmentGap: row('segmentGap', 9),
    showLabels: row('showLabels', false, { width: 500 }),
    labelPosition: row('labelPosition', 'inside', { innerRadius: 0 }),
    showPercentages: row('showPercentages', false, { width: 500 }),
    centerText: row('centerText', '42'),
    centerSubtext: row('centerSubtext', 'total'),
    startAngle: row('startAngle', 0),
    sortSegments: row('sortSegments', 'asc'),
  },
  gauge: {
    ...base,
    'animation.stagger': {
      ...played({ stagger: 3 }),
      not: 'there is one mark, and nothing for it to wait for',
    },
    'tooltip.enabled': { ...row('tooltip.enabled', true), not: 'the value is always shown' },
    'tooltip.formatter': { ...base['tooltip.formatter'], not: '`formatValue` writes the value' },
    'tooltip.followCursor': { ...base['tooltip.followCursor'], not: 'there is no tooltip' },
    dataTable: { ...row('dataTable', true), not: 'role="meter" says the one value' },
    keyboard: { ...row('keyboard', true), not: 'there is nothing to move between' },
    locale: row('locale', 'de-DE', { max: 5000 }),
    value: row('value', 90),
    min: row('min', 10),
    max: row('max', 200),
    startAngle: row('startAngle', -90),
    endAngle: row('endAngle', 90),
    thickness: row('thickness', 40),
    showValue: row('showValue', false),
    formatValue: row('formatValue', () => 'custom'),
    showMinMax: row('showMinMax', false),
    label: row('label', 'Load'),
    thresholds: row('thresholds', [{ value: 50, theme: 'magenta' }]),
    showTicks: row('showTicks', false),
    tickCount: row('tickCount', 4),
  },
  sparkline: {
    data: row('data', [1, 2]),
    width: base.width,
    height: base.height,
    theme: base.theme,
    color: row('color', 'red'),
    lineWidth: row('lineWidth', 4),
    showArea: row('showArea', true),
    areaOpacity: row('areaOpacity', 0.9, { showArea: true }),
    showEndPoint: row('showEndPoint', false),
    showMinMax: row('showMinMax', true),
    glow: base.glow,
    interpolation: row('interpolation', 'smooth'),
    animate: base.animate,
    animationDuration: { set: { animationDuration: 999 }, on: { animate: true }, replay: true },
    ariaLabel: base.ariaLabel,
    description: base.description,
    locale: base.locale,
  },
  heatmap: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('xAxis'),
    ...valueAxis('yAxis'),
    ...Object.fromEntries(
      (['xAxis', 'yAxis'] as const).flatMap((axis) => [
        [`${axis}.showGrid`, { ...row(`${axis}.showGrid`, true), not: 'the cells are the grid' }],
        [`${axis}.min`, { ...row(`${axis}.min`, 1), not: ownRange }],
        [`${axis}.max`, { ...row(`${axis}.max`, 9), not: ownRange }],
        [`${axis}.ticks`, { ...row(`${axis}.ticks`, 1), not: 'every name that fits is written' }],
      ])
    ),
    data: row('data', CELLS.slice(1)),
    layout: row('layout', 'matrix', { data: DAYS }),
    scale: row('scale', 'diverging'),
    min: row('min', 900),
    max: row('max', 1200),
    midpoint: row('midpoint', 1005, { scale: 'diverging' }),
    negativeTheme: row('negativeTheme', 'green', { scale: 'diverging', midpoint: 1005 }),
    levels: row('levels', 4),
    showValues: row('showValues', true),
    formatValue: row('formatValue', () => 'custom'),
    cellGap: row('cellGap', 9),
    cellRadius: row('cellRadius', 9),
    weekStart: row('weekStart', 1, { data: DAYS }),
    from: row('from', new Date(2026, 0, 20), { data: DAYS }),
    to: row('to', new Date(2026, 2, 9), { data: DAYS }),
  },
  candlestick: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('yAxis'),
    ...valueAxis('xAxis'),
    'yAxis.min': row('yAxis.min', 900),
    'yAxis.max': row('yAxis.max', 1200),
    'xAxis.showGrid': row('xAxis.showGrid', true),
    'xAxis.min': { ...row('xAxis.min', 1), not: noRange },
    'xAxis.max': { ...row('xAxis.max', 2), not: noRange },
    data: row('data', SESSIONS.slice(1)),
    upTheme: row('upTheme', 'yellow'),
    downTheme: row('downTheme', 'cyan'),
    showVolume: row('showVolume', false),
    showGaps: row('showGaps', false),
    crosshair: row('crosshair', false),
    maxPoints: row('maxPoints', 3),
    formatValue: row('formatValue', () => 'custom'),
  },
  treemap: {
    ...base,
    data: row('data', TREE.slice(1)),
    tileGap: row('tileGap', 12),
    showLabels: row('showLabels', false),
    showValues: row('showValues', false),
    formatValue: row('formatValue', () => 'custom'),
  },
  radar: {
    ...base,
    ...legend('top', 'start'),
    data: row('data', POINTS),
    axes: row('axes', ['Jan', 'Feb', 'Mar']),
    min: row('min', -3000),
    max: row('max', 9000),
    levels: row('levels', 3),
    gridShape: row('gridShape', 'circle'),
    showArea: row('showArea', false),
    areaOpacity: row('areaOpacity', 0.9),
    showPoints: row('showPoints', false),
    pointRadius: row('pointRadius', 8),
    lineWidth: row('lineWidth', 6),
    showLabels: row('showLabels', false),
    showLevelLabels: row('showLevelLabels', false),
    startAngle: row('startAngle', 20),
    connectNulls: row('connectNulls', true),
    formatValue: row('formatValue', () => 'custom'),
  },
  scatter: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('xAxis'),
    ...valueAxis('yAxis'),
    data: row('data', NUMBERS.slice(1)),
    pointRadius: row('pointRadius', 9, { data: [{ x: 1, y: 2 }] }),
    maxRadius: row('maxRadius', 12),
    sizeLabel: row('sizeLabel', 'Weight'),
    showTrendLine: row('showTrendLine', true),
    crosshair: row('crosshair', false),
    maxPoints: row('maxPoints', 2),
  },
};

/** Fields of the data, each on a chart that reads it */
type Field = [ChartType, without: Options, set: Options] | { not: string };

const oneSeries = (series: object, data: object[] = POINTS) => ({
  data: [{ id: 'a', name: 'Alpha', data, ...series }, SERIES[1]],
});
const onePoint = (point: object) => ({ data: [{ ...POINTS[0], ...point }, POINTS[1]] });
const spot = (point: object, series: object = {}) => ({
  data: [{ id: 'a', name: 'Alpha', data: [{ x: 1, y: 2, ...point }, { x: 3, y: 4, size: 1 }], ...series }], // prettier-ignore
});
const zone = (threshold: object) => ({ thresholds: [{ value: 60, ...threshold }] });
const cell = (field: object) => ({ data: [{ ...CELLS[0], ...field }, CELLS[1]] });
const day = (field: object) => ({ data: [{ ...DAYS[0], ...field }, DAYS[1]] });
const session = (field: object) => ({ data: [{ ...SESSIONS[0], ...field }, SESSIONS[1]] });
const tile = (field: object) => ({ data: [{ ...SEGMENTS[0], ...field }, SEGMENTS[1]] });
const group = (field: object) => ({ data: [{ ...TREE[0], ...field }, TREE[1]] });
const spokes = (field: object) => ({ axes: [{ name: 'Jan', ...field }, 'Feb', 'Mar'] });
const passedOn = 'handed to events and formatters as it is';

const FIELDS: {
  DataPoint: Record<keyof DataPoint, Field>;
  DataSeries: Record<keyof DataSeries, Field>;
  ScatterPoint: Record<'size', Field>;
  ScatterSeries: Record<'marker', Field>;
  DonutSegment: Record<keyof DonutSegment, Field>;
  GaugeThreshold: Record<keyof GaugeThreshold, Field>;
  RadarAxis: Record<keyof RadarAxis, Field>;
  HeatmapCell: Record<keyof HeatmapCell, Field>;
  HeatmapDay: Record<keyof HeatmapDay, Field>;
  CandlestickPoint: Record<keyof CandlestickPoint, Field>;
  TreemapItem: Record<keyof TreemapItem, Field>;
  TreemapGroup: Record<keyof TreemapGroup, Field>;
} = {
  DataPoint: {
    x: ['line', onePoint({}), onePoint({ x: 'New' })],
    y: ['line', onePoint({}), onePoint({ y: 5 })],
    label: ['line', onePoint({}), onePoint({ label: 'New' })],
    color: ['line', onePoint({}), onePoint({ color: 'red' })],
    meta: { not: passedOn },
  },
  DataSeries: {
    id: ['line', oneSeries({}), oneSeries({ id: 'new' })],
    name: ['line', oneSeries({}), oneSeries({ name: 'New' })],
    data: ['line', oneSeries({}), oneSeries({ data: POINTS.slice(1) })],
    theme: ['line', oneSeries({}), oneSeries({ theme: 'green' })],
    color: ['line', oneSeries({}), oneSeries({ color: 'red' })],
    visible: ['line', oneSeries({}), oneSeries({ visible: false })],
  },
  ScatterPoint: { size: ['scatter', spot({ size: 1 }), spot({ size: 9 })] },
  ScatterSeries: { marker: ['scatter', spot({}), spot({}, { marker: 'star' })] },
  DonutSegment: {
    label: ['donut', tile({}), tile({ label: 'New' })],
    value: ['donut', tile({}), tile({ value: 5 })],
    color: ['donut', tile({}), tile({ color: 'red' })],
    theme: ['donut', tile({}), tile({ theme: 'green' })],
    meta: { not: passedOn },
  },
  GaugeThreshold: {
    value: ['gauge', zone({}), zone({ value: 80 })],
    color: ['gauge', zone({}), zone({ color: 'red' })],
    theme: ['gauge', zone({}), zone({ theme: 'green' })],
    label: ['gauge', zone({}), zone({ label: 'High' })],
  },
  RadarAxis: {
    name: ['radar', spokes({}), spokes({ name: 'May' })],
    min: ['radar', spokes({}), spokes({ min: -5000 })],
    max: ['radar', spokes({}), spokes({ max: 9000 })],
  },
  HeatmapCell: {
    x: ['heatmap', cell({}), cell({ x: 'New' })],
    y: ['heatmap', cell({}), cell({ y: 'New' })],
    value: ['heatmap', cell({}), cell({ value: 5 })],
    label: ['heatmap', cell({}), cell({ label: 'New' })],
    meta: { not: passedOn },
  },
  HeatmapDay: {
    date: ['heatmap', day({}), day({ date: new Date(2026, 1, 3) })],
    value: ['heatmap', day({}), day({ value: 5 })],
    label: ['heatmap', day({}), day({ label: 'New' })],
    meta: { not: passedOn },
  },
  CandlestickPoint: {
    x: ['candlestick', session({}), session({ x: new Date(2026, 0, 2) })],
    open: ['candlestick', session({}), session({ open: 990 })],
    high: ['candlestick', session({}), session({ high: 1100 })],
    low: ['candlestick', session({}), session({ low: 900 })],
    close: ['candlestick', session({}), session({ close: 990 })],
    volume: ['candlestick', session({}), session({ volume: 5 })],
    label: ['candlestick', session({}), session({ label: 'New' })],
    meta: { not: passedOn },
  },
  TreemapItem: {
    label: ['treemap', tile({}), tile({ label: 'New' })],
    value: ['treemap', tile({}), tile({ value: 5 })],
    color: ['treemap', tile({}), tile({ color: 'red' })],
    theme: ['treemap', tile({}), tile({ theme: 'green' })],
    meta: { not: passedOn },
  },
  TreemapGroup: {
    label: ['treemap', group({}), group({ label: 'New' })],
    children: ['treemap', group({}), group({ children: SEGMENTS })],
    color: ['treemap', group({}), group({ color: 'red' })],
    theme: ['treemap', group({}), group({ theme: 'green' })],
  },
};

// ============================================================================
// What a chart looks like
// ============================================================================

interface AnyChart {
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

function create(type: ChartType, el: HTMLElement, options: Options): AnyChart {
  const all = { animate: false, ...DATA[type], ...options };
  return createChart<ChartType>(type, el, all);
}

/** Markup in every state a reader can see: at rest, hovered, linked, in the entry animation */
function look(type: ChartType, options: Options, change?: Options): string[] {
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

// ============================================================================
// Tests
// ============================================================================

const rows = (Object.keys(TABLES) as ChartType[]).flatMap((type) =>
  Object.entries<Row>(TABLES[type]).map(([path, entry]) => [type, path, entry] as const)
);

describe('every option', () => {
  it.each(rows)('%s: %s', (type, path, entry) => {
    const { set = {}, on = {} } = entry;
    // New data plays the entry animation again; a gauge moves on from the value it has
    const data = 'replay' in entry ? { ...DATA[type] } : {};
    const start = type === 'gauge' && 'replay' in entry ? { value: 0 } : {};
    const before = look(type, on);
    const created = look(type, { ...on, ...set });
    const changed = look(type, { ...on, ...start }, { ...set, ...data });
    if ('not' in entry) {
      expect(created, `${path} applies now: ${entry.not}?`).toEqual(before);
      expect(entry.not).not.toBe('');
      return;
    }
    expect(created, `${path} does nothing at creation`).not.toEqual(before);
    expect(changed, `${path} does something else through setOptions()`).toEqual(created);
  });
});

describe('every data field', () => {
  const fields = Object.entries(FIELDS).flatMap(([name, table]) =>
    Object.entries<Field>(table).map(([key, field]) => [name, key, field] as const)
  );

  it.each(fields)('%s.%s', (_name, _key, field) => {
    if (!Array.isArray(field)) {
      expect(field.not).toBe(passedOn);
      return;
    }
    const [type, without, set] = field;
    expect(look(type, set)).not.toEqual(look(type, without));
    expect(look(type, without, set)).toEqual(look(type, set));
  });
});

describe('every event', () => {
  const EMITTERS: Record<ChartEventType, ChartType[] | { not: string }> = {
    pointHover: ['line', 'radar', 'scatter', 'heatmap'],
    pointClick: ['line', 'radar', 'scatter', 'heatmap'],
    barHover: ['bar', 'candlestick'],
    barClick: ['bar', 'candlestick'],
    segmentHover: ['donut', 'treemap'],
    segmentClick: ['donut', 'treemap'],
    resize: Object.keys(DATA) as ChartType[],
    legendClick: { not: 'no legend is interactive: the name stays for the types' },
  };

  it.each(Object.entries(EMITTERS))('%s', (name, types) => {
    for (const type of Object.keys(DATA) as ChartType[]) {
      const el = mount();
      const chart = create(type, el, {}) as ChartInstanceMap['line'];
      const heard = vi.fn();
      chart.on(name as ChartEventType, heard);
      const mark = el.querySelector('[data-item]');
      mark?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      mark?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      el.querySelectorAll('[class*="legend"]').forEach((part) =>
        part.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      );
      chart.resize(300, 200);
      const expected = Array.isArray(types) && types.includes(type);
      expect(heard.mock.calls.length, `${type} ${name}`).toBe(expected ? 1 : 0);
      if (expected) {
        expect(heard.mock.calls[0][0]).toMatchObject({ type: name });
      }
    }
  });
});

describe('every method', () => {
  const METHODS: Record<keyof ChartInstance, (chart: ChartInstanceMap['line'], el: Element) => unknown> = {
    update: (chart) => chart.update([]),
    setOptions: (chart) => chart.setOptions({ ariaLabel: 'New' }),
    resize: (chart) => chart.resize(300, 200),
    destroy: (chart) => chart.destroy(),
    getSVG: (chart, el) => expect(chart.getSVG()).toBe(el.querySelector('svg')),
    toSVG: (chart) => expect(chart.toSVG()).toMatch(/^<svg.*<\/svg>$/s),
    on: () => {},
    off: () => {},
  }; // prettier-ignore

  it.each(Object.entries(METHODS))('%s works on every chart', (name, call) => {
    for (const type of Object.keys(DATA) as ChartType[]) {
      const el = mount();
      const chart = create(type, el, {}) as ChartInstanceMap['line'];
      const before = el.innerHTML;
      if (name === 'update' && type === 'gauge') {
        (chart as AnyChart).update(90);
      } else {
        call(chart, el);
      }
      const changes = ['update', 'setOptions', 'resize', 'destroy'].includes(name);
      expect(el.innerHTML === before, `${type}.${name}()`).toBe(!changes);
    }
  });

  it('off() removes one handler, or all of an event', () => {
    const el = mount();
    const chart = create('bar', el, {}) as ChartInstanceMap['bar'];
    const [first, second, third] = [vi.fn(), vi.fn(), vi.fn()];
    [first, second, third].forEach((handler) => chart.on('barClick', handler));
    const click = () =>
      el.querySelector('[data-item]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    chart.off('barClick', first);
    click();
    chart.off('barClick');
    click();
    expect([first, second, third].map((handler) => handler.mock.calls.length)).toEqual([0, 1, 1]);
  });
});
