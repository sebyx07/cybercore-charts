/**
 * Every documented option does something, at creation and through setOptions(). The tables are typed
 * by src/types.ts: an option without a row does not compile, and a row whose option changes nothing
 * fails. What does not apply to a chart is listed with the reason, and fails as soon as it does apply.
 */

import { describe, expect, it } from 'vitest';

import {
  CELLS,
  DATA,
  DAYS,
  FLOW,
  hour,
  LANES,
  look,
  NUMBERS,
  type Options,
  POINTS,
  SEGMENTS,
  SESSIONS,
  stubBrowser,
  TREE,
} from './look';

import type { ChartOptionsMap, ChartType } from '../../src/index';
import type {
  AnimationConfig,
  AxisConfig,
  ChartPadding,
  GlowConfig,
  LegendConfig,
  TooltipConfig,
} from '../../src/types';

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

const AXIS: Record<keyof AxisConfig, unknown> = {
  show: false,
  showGrid: false,
  showLabels: false,
  min: -1500,
  max: 4000,
  ticks: 2,
  formatLabel,
  label: 'Name',
  scale: 'log',
};

/** An axis of quantities */
const valueAxis = <T extends 'xAxis' | 'yAxis'>(axis: T) =>
  Object.fromEntries(
    Object.entries(AXIS).map(([key, value]) => [`${axis}.${key}`, row(`${axis}.${key}`, value)])
  ) as Record<`${T}.${keyof AxisConfig}`, Applies>;

const noLog = 'only the values of line, bar and scatter charts take a logarithmic scale';
const noRange = 'a category axis has no range: its categories come from the data';
const ownRange = 'the range of the colour scale is `min` and `max` of the chart';

const TABLES: { [K in ChartType]: Table<K> } = {
  line: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('xAxis'),
    ...valueAxis('yAxis'),
    'xAxis.scale': { ...row('xAxis.scale', 'log'), not: noLog },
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
    stacked: row('stacked', true),
    zoom: row('zoom', true),
    annotations: row('annotations', [{ type: 'line', y: 1000, label: 'Limit' }]),
    syncGroup: row('syncGroup', 'group'),
  },
  bar: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('yAxis'),
    ...valueAxis('xAxis'),
    'xAxis.showGrid': row('xAxis.showGrid', true),
    'xAxis.scale': row('xAxis.scale', 'log', { orientation: 'horizontal' }),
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
    'xAxis.scale': { ...row('xAxis.scale', 'log'), not: noLog },
    'yAxis.scale': { ...row('yAxis.scale', 'log'), not: noLog },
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
    'xAxis.scale': { ...row('xAxis.scale', 'log'), not: noLog },
    'yAxis.scale': { ...row('yAxis.scale', 'log'), not: noLog },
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
  timeline: {
    ...base,
    ...legend('bottom', 'start'),
    ...valueAxis('xAxis'),
    'xAxis.scale': row('xAxis.scale', 'linear'),
    'xAxis.min': row('xAxis.min', hour(8)),
    'xAxis.max': row('xAxis.max', '2026-03-12T15:00'),
    'xAxis.ticks': row('xAxis.ticks', 1),
    data: row('data', LANES.slice(1)),
    now: row('now', hour(12)),
    statuses: row('statuses', { down: { label: 'Down', theme: 'magenta' } }),
    barHeight: row('barHeight', 12),
    borderRadius: row('borderRadius', 6),
    showLabels: row('showLabels', false),
    annotations: row('annotations', [{ type: 'line', x: hour(10), label: 'Deploy' }]),
    formatValue: row('formatValue', () => 'custom', { xAxis: { scale: 'linear' } }),
  },
  sankey: {
    ...base,
    data: row('data', FLOW.slice(1)),
    orientation: row('orientation', 'vertical'),
    align: row('align', 'left'),
    nodeWidth: row('nodeWidth', 24),
    nodePadding: row('nodePadding', 40),
    iterations: row('iterations', 0),
    linkColor: row('linkColor', 'source'),
    showLabels: row('showLabels', false),
    showValues: row('showValues', false),
    labelPosition: row('labelPosition', 'outside'),
    animateFlow: { set: { animateFlow: true }, on: { animate: true }, replay: true },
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

const ROWS = (Object.keys(TABLES) as ChartType[]).flatMap((type) =>
  Object.entries<Row>(TABLES[type]).map(([path, entry]) => [type, path, entry] as const)
);

/** Tests one half of the rows: a file is the smallest thing that `bun test --parallel` spreads. */
export function testOptions(half: 0 | 1): void {
  stubBrowser();
  /** The chart without the option is the same for most rows of a type. */
  const plain = new Map<ChartType, string[]>();
  const without = (type: ChartType, on?: Options): string[] => {
    if (on) return look(type, on);
    const known = plain.get(type) ?? look(type, {});
    plain.set(type, known);
    return known;
  };

  describe('every option', () => {
    it.each(ROWS.filter((_, i) => i % 2 === half))('%s: %s', (type, path, entry) => {
      const { set = {}, on = {} } = entry;
      const before = without(type, entry.on);
      const created = look(type, { ...on, ...set });
      if ('not' in entry) {
        expect(created, `${path} applies now: ${entry.not}?`).toEqual(before);
        expect(entry.not).not.toBe('');
        return;
      }
      expect(created, `${path} does nothing at creation`).not.toEqual(before);
      // New data plays the entry animation again. A gauge moves on from the value it has, and line
      // and bar charts compare the points, so they start with others
      const data = 'replay' in entry ? { ...DATA[type] } : {};
      const others: Partial<Record<ChartType, Options>> = {
        gauge: { value: 0 },
        line: { data: [] },
        bar: { data: [] },
      };
      const start = 'replay' in entry ? others[type] : {};
      const changed = look(type, { ...on, ...start }, { ...set, ...data });
      expect(changed, `${path} does something else through setOptions()`).toEqual(created);
    });
  });
}
