// @vitest-environment happy-dom
/**
 * Every documented data field, event and method does something. The tables are typed by
 * src/types.ts: a field without a row does not compile, and a row whose field changes nothing fails.
 * The options are in tests/helpers/options.ts.
 */

import { describe, expect, it, vi } from 'vitest';

import { mount } from './helpers/dom';
import {
  type AnyChart,
  CELLS,
  create,
  DATA,
  DAYS,
  FLOW,
  hour,
  LANES,
  look,
  type Options,
  POINTS,
  SEGMENTS,
  SERIES,
  SESSIONS,
  stubBrowser,
  TREE,
} from './helpers/look';

import type { ChartInstanceMap, ChartType } from '../src/index';
import type {
  CandlestickPoint,
  ChartEventType,
  ChartInstance,
  DataPoint,
  DataSeries,
  DonutSegment,
  GaugeThreshold,
  HeatmapCell,
  HeatmapDay,
  RadarAxis,
  SankeyData,
  SankeyLink,
  SankeyNode,
  TimelineItem,
  TimelineLane,
  TimelineStatus,
  TreemapGroup,
  TreemapItem,
} from '../src/types';

stubBrowser();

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
const happened = (field: object) => ({
  data: [{ label: 'API', items: [{ ...LANES[0].items[0], ...field }, { start: hour(9), end: hour(14) }] }],
}); // prettier-ignore
const inLane = (field: object) => ({
  data: [{ label: 'API', items: [{ start: hour(9), end: hour(12) }], ...field }, LANES[1]],
});
const looks = (field: object) => ({ statuses: { down: field } });
const flowing = (link: object) => ({ data: [{ ...FLOW[1], ...link }, FLOW[2]] });
const joined = (node: object) => ({
  data: { nodes: [{ id: 'Grid', ...node }], links: FLOW.slice(1) },
});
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
  SankeyData: Record<keyof SankeyData, Field>;
  SankeyNode: Record<keyof SankeyNode, Field>;
  SankeyLink: Record<keyof SankeyLink, Field>;
  TimelineItem: Record<keyof TimelineItem, Field>;
  TimelineLane: Record<keyof TimelineLane, Field>;
  TimelineStatus: Record<keyof TimelineStatus, Field>;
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
  SankeyData: {
    nodes: ['sankey', { data: FLOW }, joined({ label: 'New' })],
    links: ['sankey', { data: { links: FLOW } }, { data: { links: FLOW.slice(1) } }],
  },
  SankeyNode: {
    id: ['sankey', joined({ label: 'New' }), joined({ label: 'New', id: 'Wind' })],
    label: ['sankey', joined({}), joined({ label: 'New' })],
    color: ['sankey', joined({}), joined({ color: 'red' })],
    theme: ['sankey', joined({}), joined({ theme: 'green' })],
    meta: { not: passedOn },
  },
  SankeyLink: {
    source: ['sankey', flowing({}), flowing({ source: 'Coal' })],
    target: ['sankey', flowing({}), flowing({ target: 'Homes' })],
    value: ['sankey', flowing({}), flowing({ value: 5 })],
    color: ['sankey', flowing({}), flowing({ color: 'red' })],
    theme: ['sankey', flowing({}), flowing({ theme: 'green' })],
    meta: { not: passedOn },
  },
  TimelineItem: {
    start: ['timeline', happened({}), happened({ start: hour(10) })],
    end: ['timeline', happened({}), happened({ end: null })],
    label: ['timeline', happened({}), happened({ label: 'New' })],
    status: ['timeline', happened({}), happened({ status: 'slow' })],
    progress: ['timeline', happened({}), happened({ progress: 0.5 })],
    theme: ['timeline', happened({}), happened({ theme: 'green' })],
    color: ['timeline', happened({}), happened({ color: 'red' })],
    meta: { not: passedOn },
  },
  TimelineLane: {
    label: ['timeline', inLane({}), inLane({ label: 'New' })],
    items: ['timeline', inLane({}), inLane({ items: [] })],
    theme: ['timeline', inLane({}), inLane({ theme: 'green' })],
    color: ['timeline', inLane({}), inLane({ color: 'red' })],
  },
  TimelineStatus: {
    label: ['timeline', looks({}), looks({ label: 'Down' })],
    theme: ['timeline', looks({}), looks({ theme: 'green' })],
    color: ['timeline', looks({}), looks({ color: 'red' })],
  },
  TreemapGroup: {
    label: ['treemap', group({}), group({ label: 'New' })],
    children: ['treemap', group({}), group({ children: SEGMENTS })],
    color: ['treemap', group({}), group({ color: 'red' })],
    theme: ['treemap', group({}), group({ theme: 'green' })],
  },
};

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
    const created = look(type, set);
    expect(created).not.toEqual(look(type, without));
    expect(look(type, without, set)).toEqual(created);
  });
});

describe('every event', () => {
  const EMITTERS: Record<ChartEventType, ChartType[] | { not: string }> = {
    pointHover: ['line', 'radar', 'scatter', 'heatmap'],
    pointClick: ['line', 'radar', 'scatter', 'heatmap'],
    barHover: ['bar', 'candlestick', 'timeline'],
    barClick: ['bar', 'candlestick', 'timeline'],
    // The first mark of a sankey chart in the document is a link; its nodes emit point events
    segmentHover: ['donut', 'treemap', 'sankey'],
    segmentClick: ['donut', 'treemap', 'sankey'],
    resize: Object.keys(DATA) as ChartType[],
    zoom: { not: 'it takes the option and a gesture: tests/zoom.test.ts' },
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
