// @vitest-environment happy-dom
/**
 * What the data, the page and the host application throw at a chart: values
 * without a place, fixed axes, hostile colours, changes under the pointer,
 * shared containers.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LineChart } from '../src/charts/LineChart';
import { seriesTable } from '../src/charts/series';
import { defineCyberChart } from '../src/element/index';
import { createChart, createDataTable } from '../src/index';
import { svgToString } from '../src/utils/svg';
import { safeColor, themeColor } from '../src/utils/theme';
import { TooltipManager } from '../src/utils/TooltipManager';

import { mount, numbers, press, resetDocument, texts } from './helpers/dom';

import type { BaseChart } from '../src/charts/BaseChart';
import type { ChartOptionsMap, ChartType } from '../src/index';
import type {
  CandlestickPoint,
  DataPoint,
  DataSeries,
  HeatmapCell,
  SankeyLink,
  TimelineLane,
} from '../src/types';

const quiet = { animate: false } as const;
const points: DataPoint[] = [
  { x: 'Jan', y: 12 },
  { x: 'Feb', y: 30 },
  { x: 'Mar', y: 24 },
];
const cells: HeatmapCell[] = [
  { x: 'a', y: 'r', value: 1 },
  { x: 'b', y: 'r', value: 2 },
];
const sessions: CandlestickPoint[] = [1, 2, 3].map((x) => ({
  x,
  open: x,
  high: x + 2,
  low: x - 1,
  close: x + 1,
}));
const segments = [
  { label: 'A', value: 3 },
  { label: 'B', value: 5 },
];

const links: SankeyLink[] = [
  { source: 'a', target: 'b', value: 3 },
  { source: 'b', target: 'c', value: 2 },
];

const lanes: TimelineLane[] = [
  {
    label: 'a',
    items: [
      { label: 'x', start: 0, end: 5, status: 's' },
      { start: 3, end: 9 },
    ],
  },
];

const OPTIONS: { [K in ChartType]: ChartOptionsMap[K] } = {
  line: { data: points },
  bar: { data: points },
  donut: { data: segments },
  gauge: { value: 40 },
  sparkline: { data: [1, 5, 2] },
  heatmap: { data: cells },
  candlestick: { data: sessions },
  treemap: { data: segments },
  timeline: { data: lanes },
  sankey: { data: links },
  radar: { data: points },
  scatter: {
    data: [
      { x: 1, y: 2 },
      { x: 3, y: 5 },
    ],
  },
};
const TYPES = Object.keys(OPTIONS) as ChartType[];
const MARKED = TYPES.filter((type) => type !== 'gauge' && type !== 'sparkline');

interface AnyChart extends Pick<BaseChart, 'destroy' | 'on'> {
  update(data: unknown): void;
  setOptions(options: object): void;
}

/** A chart of any type, driven through what all of them have in common */
function draw(type: ChartType, el: HTMLElement, options: object = {}): AnyChart {
  return createChart(type, el, { ...quiet, ...OPTIONS[type], ...options });
}

function dataOf(type: ChartType): unknown {
  return 'data' in OPTIONS[type] ? structuredClone(OPTIONS[type].data) : 40;
}

const marks = (el: ParentNode) => [...el.querySelectorAll<SVGElement>('[data-item]')];
const labels = (el: ParentNode) => marks(el).map((mark) => mark.getAttribute('aria-label'));
const ticks = (el: ParentNode, axis: string) =>
  [...el.querySelectorAll(`[class$="${axis}"] text`)].map((text) => text.lastChild?.textContent);
const tooltips = () =>
  [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')].filter(
    (tooltip) => tooltip.style.opacity === '1'
  );

function hover(mark: Element, init: MouseEventInit = {}): void {
  mark.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 50, ...init }));
}

beforeEach(() => {
  resetDocument();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('data without a place on the chart', () => {
  it.each(['line', 'bar', 'radar', 'scatter'] as const)(
    '%s leaves out an invalid date, a missing and a NaN x value',
    (type) => {
      const day = new Date(2026, 0, 5);
      const data = [
        { x: new Date(NaN), y: 1 },
        { x: day, y: 2 },
        { x: NaN, y: 3 },
        { x: undefined, y: 4 },
        { x: null, y: 5 },
      ];
      const el = mount();
      const chart = draw(type, el, { data });
      expect(marks(el)).toHaveLength(1);
      expect(el.innerHTML).not.toMatch(/NaN|undefined|null/);
      chart.update(data);
      expect(marks(el)).toHaveLength(1);
    }
  );

  it('draws numbers beyond the last date next to dates', () => {
    const el = mount();
    draw('scatter', el, {
      data: [
        { x: new Date(2026, 0, 5), y: 1 },
        { x: 1e21, y: 2 },
      ],
    });
    expect(marks(el)).toHaveLength(2);
  });

  it.each(['line', 'bar', 'radar', 'scatter'] as const)(
    '%s draws the other series while one waits for its data',
    (type) => {
      const data = [
        { id: 'a', name: 'A', data: undefined },
        { id: 'b', name: 'B', data: dataOf(type) },
      ];
      const el = mount();
      draw(type, el, { data });
      expect(marks(el).length).toBeGreaterThan(1);
    }
  );

  it.each([
    ['line', { data: [{ x: 'a', y: -1.7e308 }, { x: 'b', y: 1.7e308 }], showArea: true }], // prettier-ignore
    ['sparkline', { data: [-1.7e308, 1.7e308, 0], showArea: true }],
    ['treemap', { data: [{ label: 'a', value: 1.7e308 }, { label: 'b', value: 1.7e308 }] }], // prettier-ignore
    ['treemap', { data: [{ label: 'a', value: 5e-324 }] }],
    ['line', { data: [1, 1, 1, 2].map((x) => ({ x, y: x })), interpolation: 'smooth' }],
  ] as Array<[ChartType, object]>)('%s keeps NaN out of the markup of %j', (type, options) => {
    const el = mount();
    draw(type, el, options);
    expect(el.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('jumps to the value of a gauge whose animation has no duration', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    const el = mount();
    draw('gauge', el, { animate: true, animation: { duration: 0 } });
    // A frame carries the time it started at, which may lie before the call
    frames.splice(0).forEach((run) => run(performance.now() - 5));
    expect(el.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(texts(el, '.cyber-chart__value-text')).toEqual(['40']);
  });

  it('draws empty data without a word in the console', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const type of ['line', 'bar'] as const) {
      draw(type, mount(), { data: [] });
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives a treemap tile to numbers only, as a donut does', () => {
    // From JSON or CSV; text would be joined where numbers are added
    const data = ['12', true, 5, 7].map((value, i) => ({ label: `${i}`, value: value as number }));
    const el = mount();
    createChart('treemap', el, { ...quiet, data: [...data, { label: 'group', children: data }] });
    expect(el.innerHTML).not.toContain('NaN');
    expect(el.querySelectorAll('[data-item]')).toHaveLength(4);
  });
});

describe('a fixed axis that cuts the data', () => {
  const plot = { top: 20, bottom: 260, left: 50, right: 380 };

  it('ends bars at the edges of the axis', () => {
    const el = mount();
    const data = [{ x: 'a', y: 80 }, { x: 'b', y: 40 }, { x: 'c', y: 200 }]; // prettier-ignore
    draw('bar', el, { data, yAxis: { min: 50, max: 100 } });
    const height = plot.bottom - plot.top;
    const tops = numbers(el, '[data-item]', 'y');
    const heights = numbers(el, '[data-item]', 'height');
    tops.forEach((top, i) => expect(top + heights[i]).toBeCloseTo(height));
    expect(heights[0]).toBeCloseTo(height * 0.6);
    expect(heights[1]).toBeCloseTo(0);
    expect(heights[2]).toBeCloseTo(height);
  });

  it('drops the points outside and clips the line there', () => {
    const el = mount();
    const data = [1, 5, 9].map((x) => ({ x, y: x * 10 }));
    const chart = draw('line', el, { data, showArea: true, xAxis: { min: 5 }, yAxis: { max: 60 } });
    expect(labels(el)).toEqual(['5: 50']);
    const paths = el.querySelectorAll('.cyber-chart__line, .cyber-chart__area-fill');
    expect(paths).toHaveLength(2);
    for (const path of paths) {
      const id = /url\(#(.+)\)/.exec(path.getAttribute('clip-path') ?? '')?.[1];
      const rect = el.querySelector(`[id="${id}"] rect`);
      expect(rect?.getAttribute('width')).toBe('330');
      expect(rect?.getAttribute('height')).toBe('240');
    }
    chart.setOptions({ xAxis: {}, yAxis: {} });
    expect(marks(el)).toHaveLength(3);
    expect(el.querySelector('[clip-path], clipPath')).toBeNull();
  });
});

describe('long lines', () => {
  const noise = (length: number) =>
    Array.from({ length }, (_, i) => ({ x: i, y: (i * 7919) % 101 }));

  it('keeps the outliers and both ends of a series over maxPoints', () => {
    const data = noise(5000);
    data[2501].y = 1000;
    data[3777].y = -900;
    const el = mount();
    draw('line', el, { data });
    const drawn = labels(el);
    expect(drawn.length).toBeLessThanOrEqual(1000);
    for (const x of [0, 2501, 3777, 4999]) {
      expect(
        drawn.some((label) => label?.startsWith(`${x}: `)),
        String(x)
      ).toBe(true);
    }
  });

  it('keeps a high and a low outlier that share a pixel column', () => {
    const data = noise(100_000);
    data[50_010].y = 1000;
    data[50_020].y = -900;
    const el = mount();
    draw('line', el, { data });
    const drawn = labels(el);
    for (const x of [50_010, 50_020]) {
      expect(
        drawn.some((label) => label?.startsWith(`${x}: `)),
        String(x)
      ).toBe(true);
    }
  });

  it.each([1, 2, 50])('stays within maxPoints: %i', (maxPoints) => {
    const el = mount();
    draw('line', el, { data: noise(3000), maxPoints, simplifyTolerance: 0 });
    // The two ends are always there
    expect(marks(el).length).toBeLessThanOrEqual(Math.max(2, maxPoints));
  });

  it('writes the rows of the hidden table that are shown, and counts the others', () => {
    const nameOf = vi.fn((point: DataPoint) => String(point.x));
    const table = seriesTable([{ id: 's', name: 'S', data: noise(20_000) }], 'Line', nameOf);
    expect(nameOf).toHaveBeenCalledTimes(500);
    expect(table.rows).toHaveLength(20_000);
    expect(createDataTable(table, 't').querySelectorAll('tbody tr')).toHaveLength(500);
  });
});

describe('texts that tell values apart', () => {
  const at = (...times: number[]) => times.map((time, i) => ({ x: new Date(time), y: i }));
  const morning = new Date(2026, 0, 5, 6).getTime();
  const HOUR = 36e5;

  it.each(['line', 'bar'] as const)('%s adds the time to dates of one day', (type) => {
    const el = mount();
    draw(type, el, { locale: 'en-US', data: at(morning, morning + 6 * HOUR) });
    expect(labels(el)).toEqual(['Jan 5, 2026, 6:00 AM: 0', 'Jan 5, 2026, 12:00 PM: 1']);
    const axis = ticks(el, type === 'line' ? 'x-axis' : 'category-axis');
    expect(axis).toEqual(['06:00 AM', '12:00 PM']);
    expect(texts(el, 'tbody th')).toEqual(['Jan 5, 2026, 6:00 AM', 'Jan 5, 2026, 12:00 PM']);
  });

  it('names the columns and rows of a heatmap by their time on one day', () => {
    const hours = at(morning, morning + 6 * HOUR).map(({ x }) => x);
    const el = mount();
    const data = hours.map((x) => ({ x, y: 'r', value: 1 }));
    draw('heatmap', el, { locale: 'en-US', data });
    expect(labels(el)).toEqual(['r, Jan 5, 2026, 6:00 AM: 1', 'r, Jan 5, 2026, 12:00 PM: 1']);
    expect(new Set(texts(el, 'thead th')).size).toBe(3);

    const rows = mount();
    draw('heatmap', rows, { data: hours.map((y) => ({ x: 'c', y, value: 1 })) });
    expect(new Set(texts(rows, 'tbody th')).size).toBe(2);
  });

  it('gives a radar chart an axis for each time of one day', () => {
    const el = mount();
    draw('radar', el, {
      locale: 'en-US',
      data: at(morning, morning + 6 * HOUR, morning + 9 * HOUR),
    });
    expect(labels(el)).toHaveLength(3);
    expect(labels(el)[0]).toBe('Jan 5, 2026, 6:00 AM: 0');
  });

  it('names the axes of a radar chart by the day when its series share the dates', () => {
    const el = mount();
    const data = at(morning, morning + 24 * HOUR, morning + 48 * HOUR);
    const shared = ['A', 'B'].map((name) => ({ id: name, name, data }));
    draw('radar', el, { locale: 'en-US', data: shared });
    expect(labels(el)[0]).toBe('A, Jan 5, 2026: 0');
    // Given axes are names: the time would keep the dates from matching them
    const given = mount();
    const axes = ['Jan 5, 2026', 'Jan 6, 2026', 'Jan 7, 2026'];
    draw('radar', given, { locale: 'en-US', axes, data: at(morning, morning + HOUR) });
    expect(labels(given)).toHaveLength(1);
  });

  it('adds seconds within a minute, and the day over several', () => {
    const seconds = mount();
    draw('line', seconds, { locale: 'en-GB', data: at(morning, morning + 1000) });
    expect(labels(seconds)).toEqual(['5 Jan 2026, 06:00:00: 0', '5 Jan 2026, 06:00:01: 1']);
    const days = mount();
    const data = at(morning, morning + HOUR, morning + 24 * HOUR);
    draw('line', days, { locale: 'en-GB', data });
    const axis = ticks(days, 'x-axis');
    expect(axis[0]).toContain('5 Jan');
    expect(axis.join()).not.toContain('…');
  });

  it('leaves daily dates as they are, whatever their time', () => {
    const el = mount();
    const data = at(morning, morning + 24 * HOUR, morning + 49 * HOUR);
    draw('line', el, { locale: 'en-US', data });
    expect(labels(el)[2]).toBe('Jan 7, 2026: 2');
  });

  it.each(['line', 'bar', 'candlestick'] as const)('%s labels a tiny value range', (type) => {
    const data =
      type === 'candlestick'
        ? [{ x: 1, open: 0.001, high: 0.004, low: 0, close: 0.002 }]
        : [{ x: 'a', y: 0.001 }, { x: 'b', y: 0.004 }]; // prettier-ignore
    const el = mount();
    draw(type, el, { data });
    const axis = ticks(el, type === 'bar' ? 'value-axis' : type === 'line' ? 'y-axis' : '__axes');
    const values = axis.filter((text) => /^[\d.]+$/.test(text ?? ''));
    expect(values.length).toBeGreaterThan(2);
    expect(new Set(values).size).toBe(values.length);
    expect(labels(el)[0]).toContain('0.001');
  });

  it('labels a price axis far from zero', () => {
    const el = mount();
    const data = [{ x: 1, open: 1.0852, high: 1.0861, low: 1.085, close: 1.0857 }];
    draw('candlestick', el, { locale: 'en-US', data });
    expect(ticks(el, '__axes')).toEqual(expect.arrayContaining(['1.085', '1.0855', '1.086']));
  });

  it('shortens the ticks of large values instead of cutting them', () => {
    for (const type of ['line', 'bar'] as const) {
      const el = mount();
      draw(type, el, { locale: 'en-US', data: [{ x: 'a', y: 90_000 }] });
      const axis = ticks(el, type === 'line' ? 'y-axis' : 'value-axis');
      expect(axis).toContain('20K');
      expect(axis.join()).not.toContain('…');
    }
  });

  it('writes the sum of 0.1 and 0.2 as 0.3', () => {
    const el = mount();
    draw('line', el, { data: [{ x: 0.1 + 0.2, y: 1 }] });
    expect(labels(el)).toEqual(['0.3: 1']);
  });

  it('keeps every digit of a time in milliseconds', () => {
    const el = mount();
    draw('line', el, { data: [{ x: 1767571234567, y: 1 }] });
    expect(labels(el)).toEqual(['1767571234567: 1']);
  });
});

describe('formatLabel on an axis of dates', () => {
  const days = [1, 2, 3].map((day) => new Date(2026, 0, day));
  const cases: Array<[ChartType, object]> = [
    ['line', { data: days.map((x) => ({ x, y: 1 })) }],
    ['scatter', { data: days.map((x) => ({ x, y: 1 })) }],
    ['candlestick', { data: days.map((x) => ({ x, open: 1, high: 3, low: 0, close: 2 })) }],
    ['heatmap', { data: days.map((x) => ({ x, y: 'r', value: 1 })) }],
  ];

  it.each(cases)('gets the date on a %s chart', (type, options) => {
    const formatLabel = vi.fn((x: Date) => `day ${x.getDate()}`);
    const el = mount();
    draw(type, el, { ...options, xAxis: { formatLabel } });
    expect(formatLabel).toHaveBeenCalled();
    expect(formatLabel.mock.calls.every(([x]) => x instanceof Date)).toBe(true);
    expect([...el.querySelectorAll('.cyber-chart__tick-label')].map((t) => t.lastChild!.textContent))
      .toContain('day 2'); // prettier-ignore
  });

  it('gets the text on a bar chart, as in 0.3', () => {
    const formatLabel = vi.fn((x: number | string) => `<${x}>`);
    draw('bar', mount(), { locale: 'en-US', data: [{ x: days[0], y: 1 }], xAxis: { formatLabel } });
    expect(formatLabel).toHaveBeenCalledWith('Jan 1, 2026');
  });
});

describe('the formatter of an axis without names', () => {
  const hidden = [{ show: false }, { showLabels: false }];
  const cases: Array<[string, ChartType, 'xAxis' | 'yAxis', object]> = [
    ['values of a line chart', 'line', 'yAxis', {}],
    ['values of a bar chart', 'bar', 'yAxis', {}],
    ['categories of a bar chart', 'bar', 'xAxis', {}],
    ['values of horizontal bars', 'bar', 'xAxis', { orientation: 'horizontal' }],
    ['categories of horizontal bars', 'bar', 'yAxis', { orientation: 'horizontal' }],
    ['prices of a candlestick chart', 'candlestick', 'yAxis', {}],
    ['values of a scatter chart', 'scatter', 'yAxis', {}],
    ['x axis of a line chart', 'line', 'xAxis', {}],
    ['x axis of a scatter chart', 'scatter', 'xAxis', {}],
    ['x axis of a candlestick chart', 'candlestick', 'xAxis', {}],
  ];

  it.each(cases)('is not called: %s', (_, type, axis, options) => {
    // As in 0.3, where one that throws without its settings did no harm
    const formatLabel = vi.fn((): string => {
      throw new Error('no settings');
    });
    for (const off of hidden) {
      const el = mount();
      draw(type, el, { ...options, [axis]: { ...off, formatLabel } });
      expect(marks(el).length).toBeGreaterThan(0);
    }
    expect(formatLabel).not.toHaveBeenCalled();
  });

  it.each(['line', 'scatter'] as const)('leaves the grid of a %s chart as it is', (type) => {
    const grid = (xAxis: object) => {
      const el = mount();
      const data = Array.from({ length: 40 }, (_, x) => ({ x: x * 1000, y: x }));
      draw(type, el, { data, xAxis });
      return numbers(el, '.cyber-chart__x-axis .cyber-chart__grid-line', 'x1');
    };
    expect(grid({}).length).toBeGreaterThan(2);
    expect(grid({ showLabels: false })).toEqual(grid({}));
  });
});

describe('category names of bars', () => {
  const hours = Array.from({ length: 24 }, (_, i) => ({
    x: `${String(i).padStart(2, '0')}:00`,
    y: i,
  }));

  it('names as many categories as xAxis.ticks allows, in full', () => {
    const el = mount();
    draw('bar', el, { data: hours, xAxis: { ticks: 6 } });
    expect(ticks(el, 'category-axis')).toEqual(['00:00', '04:00', '08:00', '12:00', '16:00', '20:00']); // prettier-ignore
  });

  it('names every n-th category when there is no room for a readable name on each', () => {
    const el = mount();
    draw('bar', el, { data: hours });
    const names = ticks(el, 'category-axis');
    expect(names.length).toBeGreaterThan(4);
    expect(names.join()).not.toContain('…');
  });

  it('names all of them while they can be read', () => {
    const el = mount();
    draw('bar', el, { data: hours.slice(0, 7) });
    expect(ticks(el, 'category-axis')).toHaveLength(7);
  });

  it('thins the names of lying bars before they overlap', () => {
    const el = mount();
    const data = Array.from({ length: 100 }, (_, i) => ({ x: `n${i}`, y: i }));
    draw('bar', el, { data, orientation: 'horizontal' });
    const names = ticks(el, 'category-axis');
    expect(names.length).toBeGreaterThan(10);
    expect(names.length).toBeLessThanOrEqual(240 / 11);
  });
});

describe('colours from outside', () => {
  const HOSTILE = [
    'url(https://evil.example/x.svg#a)',
    'URL( https://evil.example/x.svg#a )',
    '\\75rl(https://evil.example/x.svg#a)',
    'red;background:url(https://evil.example/x)',
    '"><img src="https://evil.example/x">',
    'red}</style><script>evil</script>',
    'var(--x, url(https://evil.example/x))',
  ];
  const series = (color: string): DataSeries[] => [
    { id: 's', name: 'S', color, data: points.map((point) => ({ ...point, color })) },
  ];
  const painted: Record<ChartType, (color: string) => object> = {
    line: (color) => ({ data: series(color), showArea: true, annotations: [{ type: 'line', y: 5, color }] }), // prettier-ignore
    bar: (color) => ({ data: series(color), annotations: [{ type: 'band', y: [1, 5], color }] }),
    donut: (color) => ({ data: [{ label: 'a', value: 1, color }] }),
    gauge: (color) => ({ value: 5, thresholds: [{ value: 50, color }] }),
    sparkline: (color) => ({ data: [1, 2], color, showArea: true }),
    heatmap: (color) => ({ data: cells, theme: color, scale: 'diverging', negativeTheme: color }),
    candlestick: (color) => ({ data: sessions, upTheme: color, downTheme: color, theme: color }),
    treemap: (color) => ({ data: [{ label: 'g', color, children: [{ label: 'a', value: 1, color }] }] }), // prettier-ignore
    timeline: (color) => ({ data: [{ label: 'a', color, items: [{ start: 0, end: 5, color }, { start: 6, status: 's' }] }], statuses: { s: { color } }, annotations: [{ type: 'line', x: 2, color }] }), // prettier-ignore
    sankey: (color) => ({ data: { nodes: [{ id: 'a', color }], links: [{ source: 'a', target: 'b', value: 1, color }, { source: 'b', target: 'c', value: 1 }] } }), // prettier-ignore
    radar: (color) => ({ data: series(color) }),
    scatter: (color) => ({ data: [{ id: 's', name: 'S', color, data: [{ x: 1, y: 2, color }] }] }),
  };

  function expectClean(root: ParentNode & Node, where: string): void {
    const html = root instanceof Element ? root.outerHTML : document.body.outerHTML;
    // The attributes of a custom element are the page's own text
    expect(html.replace(/ (data|options)="[^"]*"/g, ''), where).not.toMatch(/evil/i);
    expect(root.querySelector('img, script, style'), where).toBeNull();
  }

  it.each(TYPES)('%s paints no hostile colour, on the chart or in its tooltip', (type) => {
    for (const color of HOSTILE) {
      const el = mount();
      const chart = draw(type, el, painted[type](color));
      marks(el)[0]?.focus();
      expectClean(document.body, color);
      expect(svgToString(el.querySelector('svg')!), color).not.toMatch(/evil/i);
      chart.setOptions(painted[type](color));
      expectClean(document.body, color);
      chart.destroy();
    }
  });

  it.each(TYPES)('<cyber-chart type="%s"> takes none from its attributes', (type) => {
    defineCyberChart();
    for (const color of HOSTILE) {
      const { data, value, ...options } = painted[type](color) as Record<string, unknown>;
      const el = document.createElement('cyber-chart');
      el.setAttribute('type', type);
      el.setAttribute('data', JSON.stringify(data ?? value));
      el.setAttribute('options', JSON.stringify({ ...quiet, ...options }));
      document.body.append(el);
      expect(el.querySelector('svg'), color).not.toBeNull();
      expectClean(document.body, color);
      el.remove();
    }
  });

  it('takes modern colour syntax', () => {
    expect(safeColor('rgb(255 0 0 / 50%)')).toBe('rgb(255 0 0 / 50%)');
    const el = mount();
    draw('line', el, { data: series('rgb(255 0 0 / 50%)') });
    expect(el.querySelector('.cyber-chart__line')?.getAttribute('stroke')).toContain('/ 50%');
  });

  it('falls back to the colour the mark would have without one', () => {
    const el = mount();
    draw('gauge', el, { value: 5, thresholds: [{ value: 50, color: HOSTILE[0], theme: 'green' }] });
    expect(el.querySelector<SVGElement>('.cyber-chart__value-arc')?.style.stroke).toContain(
      '--cyber-green-500'
    );
  });

  it('takes a theme by name only, not what every object has', () => {
    expect(themeColor('toString' as 'cyan')).toBe(themeColor('cyan'));
  });

  it('leaves characters out of the file that would make it unreadable', () => {
    const el = mount();
    draw('bar', el, { data: [{ x: 'a\u0008b\ud800c🚀', y: 1 }] });
    const file = svgToString(el.querySelector('svg')!);
    expect(file).toContain('abc🚀');
  });
});

describe('a render under the pointer or the focus', () => {
  describe('and a click', () => {
    /** Clicks the first mark of a chart whose hover handler runs `change`, and returns what it says */
    function clicked(type: ChartType, change: (chart: AnyChart, el: Element) => void) {
      const el = mount();
      const chart = draw(type, el);
      const [label] = labels(el);
      const said: Array<string | null> = [];
      let changed = false;
      for (const kind of ['pointHover', 'barHover', 'segmentHover'] as const) {
        chart.on(kind, () => {
          if (!changed) {
            changed = true;
            change(chart, el);
          }
        });
      }
      for (const kind of ['pointClick', 'barClick', 'segmentClick'] as const) {
        chart.on(kind, ({ target }) => {
          expect(target?.isConnected).toBe(true);
          said.push(target!.getAttribute('aria-label'));
        });
      }
      marks(el)[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(changed).toBe(true);
      return { label, said };
    }
    const reversed = (type: ChartType): unknown[] => (dataOf(type) as unknown[]).reverse();

    const CHANGES: Array<[string, (chart: AnyChart, el: Element, type: ChartType) => void]> = [
      ['draws the same data again', (chart, _, type) => chart.update(dataOf(type))],
      ['reverses the order', (chart, _, type) => chart.update(reversed(type))],
      ['removes all marks', (chart) => chart.update([])],
      ['destroys the chart', (chart) => chart.destroy()],
      ['focuses another mark', (_, el) => marks(el)[1].focus()],
    ];
    it.each(CHANGES)('reports the mark that was clicked when a hover handler %s', (_, change) => {
      for (const type of MARKED) {
        const { label, said } = clicked(type, (chart, el) => change(chart, el, type));
        expect(said, type).toEqual([label]);
      }
    });

    // Neither the name nor the place on the axis tells these apart
    it.each<[string, ChartType, object[]]>([
      ['points without a name at one x', 'scatter', [2, 3].map((y) => ({ x: 1, y }))],
      ['two series of one name', 'bar', ['a', 'b'].map((id) => ({ id, name: 'S', data: points }))],
    ])('is not taken for its neighbour: %s', (_, type, data) => {
      for (const left of [[data[0]], [data[1]], [...data].reverse()]) {
        const el = mount();
        const chart = draw(type, el, { data });
        const heard: unknown[] = [];
        for (const kind of ['pointHover', 'barHover'] as const) {
          chart.on(kind, () => chart.update(left));
        }
        chart.on('pointClick', (event) => heard.push((event.data as { point: unknown }).point));
        chart.on('barClick', (event) => {
          heard.push((event.data as { series: DataSeries }).series.id);
        });
        const clickedMark = marks(el).find(
          (mark) => !mark.getAttribute('aria-label')!.includes('3')
        )!;
        clickedMark.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(heard).toEqual([type === 'bar' ? 'a' : data[0]]);
      }
    });

    it('leaves the chart as its own handler left it', () => {
      const el = mount();
      const chart = draw('bar', el);
      const click = (index: number) =>
        marks(el)[index].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      let act = () => marks(el)[2].focus();
      chart.on('barClick', () => act());
      hover(marks(el)[0]);
      click(0);
      expect(tooltips()[0].textContent).toContain('Mar');
      act = () => chart.destroy();
      click(0);
      expect(tooltips()).toHaveLength(0);
    });

    it.each(MARKED)('%s enters a clicked mark when another mark is active', (type) => {
      const el = mount();
      const chart = draw(type, el);
      const heard = vi.fn();
      for (const kind of ['pointHover', 'barHover', 'segmentHover'] as const) chart.on(kind, heard);
      const [first, second] = marks(el);
      first.focus();
      const previous = tooltips()[0].textContent;
      second.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(heard).toHaveBeenCalledTimes(2);
      expect(heard).toHaveBeenLastCalledWith(expect.objectContaining({ target: second }));
      expect(tooltips()[0].textContent).not.toBe(previous);
    });

    it.each(MARKED)('%s dismisses a script-clicked mark when focus leaves', (type) => {
      const el = mount();
      draw(type, el);
      const [first, second] = marks(el);
      first.focus();
      second.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(tooltips()).toHaveLength(1);
      document.body.appendChild(document.createElement('button')).focus();
      expect(tooltips()).toHaveLength(0);
    });

    // The pointer moved, but not onto the mark that the script clicked
    it('dismisses it also when the tooltip follows the pointer', () => {
      const el = mount();
      draw('bar', el, { tooltip: { followCursor: true } });
      const [first, second] = marks(el);
      first.focus();
      second.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      first.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      first.blur();
      expect(tooltips()).toHaveLength(0);
    });
  });

  it('leaves the focus where a click beside the marks put it', () => {
    const el = mount();
    const chart = draw('bar', el);
    const svg = el.querySelector('svg')!;
    svg.focus();
    chart.update(points);
    chart.setOptions({ theme: 'green' });
    expect(document.activeElement).toBe(svg);
  });

  it.each(MARKED)('%s gives the focus to a mark when it has marks again', (type) => {
    const el = mount();
    const chart = draw(type, el);
    chart.update([]);
    chart.update(dataOf(type));
    expect(document.activeElement).toBe(document.body);
    marks(el)[1].focus();
    chart.update([]);
    expect(document.activeElement).toBe(el.querySelector('svg'));
    chart.update(dataOf(type));
    press(document.activeElement!, 'End');
    expect(marks(el)).toContain(document.activeElement);
    expect(el.querySelector('svg')!.getAttribute('role')).toBe('group');
  });

  it('keeps the tooltip of the focused mark when the pointer leaves another one', () => {
    const el = mount();
    draw('bar', el);
    hover(marks(el)[0]);
    marks(el)[1].focus();
    marks(el)[0].dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    el.querySelector('svg')!.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tooltips()[0]?.textContent).toContain('Feb');
  });

  it('moves the tab stop without touching the other marks', () => {
    const el = mount();
    draw('bar', el, { data: Array.from({ length: 50 }, (_, x) => ({ x, y: x })) });
    marks(el)[7].focus();
    const written = vi.spyOn(Element.prototype, 'setAttribute');
    press(marks(el)[7], 'ArrowRight');
    expect(written.mock.calls.filter(([name]) => name === 'tabindex').length).toBeLessThan(3);
    written.mockRestore();
    expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    expect(marks(el)[8].getAttribute('tabindex')).toBe('0');
  });

  it('leaves the keyboard to the chart when the marks give it up', () => {
    const [el, partner] = [mount(), mount()];
    const chart = draw('bar', el, { syncGroup: 'g' });
    draw('bar', partner, { syncGroup: 'g' });
    marks(el)[0].focus();
    expect(partner.querySelector('.cyber-chart__cursor')).not.toBeNull();
    chart.setOptions({ keyboard: false });
    expect(document.activeElement).toBe(el.querySelector('svg'));
    expect(el.querySelector('svg')!.getAttribute('role')).toBe('img');
    expect(marks(el).filter((mark) => mark.hasAttribute('tabindex'))).toHaveLength(0);
    expect(tooltips()).toHaveLength(0);
    expect(partner.querySelector('.cyber-chart__cursor')).toBeNull();
  });

  it('restores keyboard focus only when the chart still holds it', () => {
    const el = mount();
    const chart = draw('bar', el);
    marks(el)[1].focus();
    chart.setOptions({ keyboard: false });
    expect(document.activeElement).toBe(el.querySelector('svg'));
    chart.setOptions({ keyboard: true });
    expect(marks(el)).toContain(document.activeElement);
    chart.setOptions({ keyboard: false });
    const input = document.body.appendChild(document.createElement('input'));
    input.focus();
    chart.setOptions({ keyboard: true });
    expect(document.activeElement).toBe(input);
  });

  it.each(MARKED)('%s keeps focus and tooltip on the mark, without telling again', (type) => {
    const el = mount();
    const chart = draw(type, el);
    const heard = vi.fn();
    for (const event of ['pointHover', 'barHover', 'segmentHover'] as const) {
      chart.on(event, heard);
    }
    marks(el)[1].focus();
    expect(heard).toHaveBeenCalledTimes(1);

    chart.update(dataOf(type));
    expect(document.activeElement).toBe(marks(el)[1]);
    expect(tooltips()).toHaveLength(1);
    chart.setOptions({ theme: 'green' });
    expect(document.activeElement).toBe(marks(el)[1]);
    expect(heard).toHaveBeenCalledTimes(1);

    press(marks(el)[1], 'Escape');
    chart.update(dataOf(type));
    expect(tooltips()).toHaveLength(0);
    expect(document.activeElement).toBe(marks(el)[1]);
  });

  it.each(MARKED)('%s hides the tooltip of a mark that is gone', (type) => {
    const el = mount();
    const chart = draw(type, el);
    hover(marks(el)[1]);
    expect(tooltips()).toHaveLength(1);
    chart.update([]);
    expect(tooltips()).toHaveLength(0);
  });

  it('shows the new value, and lets go when the pointer reaches the background', () => {
    const el = mount();
    const chart = draw('bar', el);
    hover(marks(el)[1]);
    chart.update(points.map((point) => ({ ...point, y: 7 })));
    expect(tooltips()[0].textContent).toContain('Feb: 7');
    hover(el.querySelector('svg')!);
    expect(tooltips()).toHaveLength(0);
  });

  it('tells once about a mark that is replaced while the pointer rests on it', () => {
    const el = mount();
    const chart = draw('bar', el);
    const heard = vi.fn(() => chart.setOptions({ theme: 'green' }));
    chart.on('barHover', heard);
    // Browsers report the pointer again for the new element under it
    for (let i = 0; i < 5; i++) {
      hover(marks(el)[1]);
    }
    expect(heard).toHaveBeenCalledTimes(1);
    hover(marks(el)[2]);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it.each(MARKED)('%s keeps the tooltip at its mark when a handler draws again', (type) => {
    const el = mount();
    const chart = draw(type, el);
    // A mark that was replaced is nowhere: the browser measures it as an empty box at 0, 0
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      return this.isConnected && this.matches('svg *')
        ? new DOMRect(200, 100, 20, 20)
        : new DOMRect();
    });
    const again = () => chart.update(dataOf(type));
    (['pointHover', 'barHover', 'segmentHover'] as const).forEach((name) => chart.on(name, again));
    marks(el)[1].focus();
    expect(tooltips()).toHaveLength(1);
    expect(parseFloat(tooltips()[0].style.left)).toBeGreaterThan(200);
  });

  it.each(MARKED)('%s leaves no tooltip when a handler destroys it', (type) => {
    const el = mount();
    const chart = draw(type, el);
    const end = () => chart.destroy();
    (['pointHover', 'barHover', 'segmentHover'] as const).forEach((name) => chart.on(name, end));
    const thrown = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener('error', thrown);
    expect(() => hover(marks(el)[1])).not.toThrow();
    window.removeEventListener('error', thrown);
    expect(thrown).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[role="tooltip"]')).toHaveLength(0);
  });

  it('does not take the focus of the page', () => {
    const el = mount();
    const chart = draw('bar', el);
    const input = document.body.appendChild(document.createElement('input'));
    input.focus();
    chart.update(points);
    expect(document.activeElement).toBe(input);
  });

  it.each(MARKED)('%s leaves key presses with a modifier to the browser', (type) => {
    const el = mount();
    draw(type, el);
    marks(el)[0].focus();
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true }); // prettier-ignore
    marks(el)[0].dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('the container', () => {
  it('updates accessibility text for subclass IDs containing selector characters', () => {
    class Quoted extends LineChart {
      protected override ref(name: string): string {
        return `${super.ref(name)}"\\`;
      }
    }
    const el = mount().attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    const chart = new Quoted(el, {
      ...quiet,
      data: points,
      ariaLabel: 'Name',
      description: 'Details',
    });
    const svg = chart.getSVG();
    expect(svg.querySelector('title')?.textContent).toBe('Name');
    expect(svg.querySelector('desc')?.textContent).toBe('Details');
    chart.setOptions({ ariaLabel: 'New name', description: 'New details' });
    expect(svg.querySelector('title')?.textContent).toBe('New name');
    expect(svg.querySelector('desc')?.textContent).toBe('New details');
  });

  it.each(TYPES)('%s keeps accessibility text in its own elements after insertion', (type) => {
    const el = mount();
    const chart = draw(type, el, { ariaLabel: 'Chart name', description: 'Chart description' });
    const svg = el.querySelector('svg')!;
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.example { fill: red; }';
    svg.prepend(style);
    chart.setOptions({ theme: 'green' });
    expect(style.textContent).toBe('.example { fill: red; }');
    expect(svg.querySelector(`[id="${svg.getAttribute('aria-labelledby')}"]`)?.textContent).toBe(
      'Chart name'
    );
    expect(svg.querySelector(`[id="${svg.getAttribute('aria-describedby')}"]`)?.textContent).toBe(
      'Chart description'
    );
  });

  it.each(TYPES)('%s holds nothing of its SVG once it is destroyed', (type) => {
    const el = mount();
    const chart = draw(type, el);
    const svg = el.querySelector('svg')!;
    if (marks(el)[0]) {
      hover(marks(el)[0]);
    }
    chart.destroy();
    const seen = new Set<object>();
    const holdsSVG = (value: unknown): boolean => {
      if (value instanceof Event) return holdsSVG(value.target);
      if (value instanceof Node) return svg.contains(value);
      if (!value || typeof value !== 'object' || seen.has(value)) return false;
      if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) return false;
      seen.add(value);
      return Object.values(value).some(holdsSVG);
    };
    expect(holdsSVG([{ group: svg.firstElementChild }])).toBe(true);
    const held = Object.entries(chart).filter(([, value]) => holdsSVG(value));
    expect(held.map(([name]) => name)).toEqual([]);
    expect(() => chart.destroy()).not.toThrow();
  });

  it.each(TYPES)('%s takes the place of the chart before it', (type) => {
    const el = mount();
    const first = draw(type, el);
    const second = draw(type, el);
    first.update(dataOf(type));
    first.destroy();
    expect(el.querySelectorAll('svg')).toHaveLength(1);
    expect(el.querySelectorAll('table').length).toBeLessThanOrEqual(1);
    second.destroy();
    expect(el.childNodes).toHaveLength(0);
  });

  it('keeps what the page added to it', () => {
    const el = mount();
    const chart = draw('bar', el);
    const note = el.appendChild(document.createElement('p'));
    chart.destroy();
    expect([...el.childNodes]).toEqual([note]);
  });

  it('stops nothing and starts nothing after destroy()', () => {
    const frame = vi.fn(() => 1);
    const el = mount();
    const chart = draw('gauge', el, { animate: true });
    chart.destroy();
    vi.stubGlobal('requestAnimationFrame', frame);
    chart.update(80);
    expect(frame).not.toHaveBeenCalled();
  });

  it.each(TYPES)('%s is drawn and destroyed where there are no animation frames', (type) => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cancelAnimationFrame', undefined);
    const el = mount();
    const chart = draw(type, el);
    expect(() => chart.destroy()).not.toThrow();
    expect(el.childNodes).toHaveLength(0);
  });

  it('leaves nothing on the page when the first render throws', () => {
    const added = vi.spyOn(document, 'addEventListener');
    const formatLabel = () => {
      throw new Error('broken');
    };
    expect(() => draw('bar', mount(), { yAxis: { formatLabel } })).toThrow('broken');
    // The document would keep the chart, and all of its data, for good
    expect(added).not.toHaveBeenCalled();
  });

  it('sizes the root without calling a subclass that is not ready', () => {
    class Zoomed extends LineChart {
      readonly #zoom = 2;
      protected override updateSVGDimensions(width: number, height: number): void {
        super.updateSVGDimensions(width * this.#zoom, height);
      }
    }
    const el = mount();
    const chart = new Zoomed(el, { ...quiet, data: points, width: 300, height: 200 });
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 300 200');
    expect(svg.getAttribute('width')).toBe('300');
    chart.resize(400, 200);
    expect(svg.getAttribute('width')).toBe('800');
  });

  it('lets a responsive chart shrink with a grid or flex cell', () => {
    const el = mount();
    const chart = draw('line', el, { responsive: true });
    expect(el.querySelector('svg')?.style.maxWidth).toBe('100%');
    chart.setOptions({ responsive: false });
    expect(el.querySelector('svg')?.style.maxWidth).toBe('');
  });

  it('gives a responsive gauge its size back when there is room again', () => {
    let resize = (_width: number, _height: number): void => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: unknown[]) => void) {
          resize = (width, height) => callback([{ contentRect: { width, height } }]);
        }
        observe() {}
        disconnect() {}
      }
    );
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
    const frames: Array<() => void> = [];
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
    const gauge = (heightOf: (svg: SVGSVGElement) => number) => {
      const el = mount();
      const chart = draw('gauge', el, { responsive: true });
      // A height that cannot be drawn is none
      vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
      chart.setOptions({ height: -5 });
      const svg = el.querySelector('svg')!;
      Object.defineProperty(el, 'clientHeight', { get: () => heightOf(svg) });
      return (width: number, height: number) => {
        resize(width, height);
        frames.splice(0).forEach((run) => run());
        return Number(svg.getAttribute('width'));
      };
    };

    // As tall as the chart in it: 300 was asked for, by default
    const auto = gauge((svg) => parseFloat(svg.style.height || svg.getAttribute('height')!));
    expect(auto(500, 300)).toBe(300);
    expect(auto(200, 300)).toBe(200);
    expect(auto(500, 200)).toBe(300);
    expect(auto(260, 300)).toBe(260);

    // A least height the shrunken gauge does not reach
    const least = gauge((svg) =>
      Math.max(250, parseFloat(svg.style.height || svg.getAttribute('height')!))
    );
    expect(least(200, 300)).toBe(200);
    expect(least(500, 250)).toBe(300);

    // A greatest height below the one asked for
    const most = gauge((svg) =>
      Math.min(250, parseFloat(svg.style.height || svg.getAttribute('height')!))
    );
    expect(most(200, 250)).toBe(200);
    expect(most(500, 200)).toBe(250);

    // A height of its own is the limit, also when the chart fills it
    const fixed = gauge(() => 300);
    expect(fixed(300, 600)).toBe(300);
    expect(fixed(600, 300)).toBe(300);
    expect(fixed(600, 200)).toBe(200);
    expect(fixed(700, 200)).toBe(200);
    expect(document.querySelector<SVGElement>('svg')!.style.height).toBe('');
  });

  it('keeps the mark active that is pressed in a shadow tree', () => {
    const host = mount();
    const el = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    const chart = draw('line', el);
    const hovered = vi.fn();
    chart.on('pointHover', hovered);
    const [mark] = marks(el);
    hover(mark);
    // In a browser the document sees the host as the target, not the mark in it
    const press = new MouseEvent('pointerdown', { bubbles: true, composed: true });
    vi.spyOn(press, 'target', 'get').mockReturnValue(host);
    mark.dispatchEvent(press);
    mark.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(hovered).toHaveBeenCalledTimes(1);
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    hover(mark);
    expect(hovered).toHaveBeenCalledTimes(2);
  });

  it('finds the motion and contrast settings of the page from a shadow tree', () => {
    const root = mount().attachShadow({ mode: 'open' });
    document.documentElement.setAttribute('data-motion', 'reduce');
    document.documentElement.setAttribute('data-contrast', 'high');
    const el = root.appendChild(document.createElement('div'));
    draw('bar', el, { animate: true });
    expect(el.querySelector('[style*="transition"]')).toBeNull();
    expect(el.querySelector('[filter]')).toBeNull();
  });
});

describe('two copies of the library on one page', () => {
  it('give their charts different ids', async () => {
    const area = { ...quiet, data: points, showArea: true };
    vi.resetModules();
    const first = await import('../src/index');
    first.createChart('line', mount(), area);
    vi.resetModules();
    const second = await import('../src/index');
    expect(second.createChart).not.toBe(first.createChart);
    second.createChart('line', mount(), area);
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the tooltip', () => {
  /** What the browser has and happy-dom lacks: popovers in the top layer */
  function withPopovers(): Array<[Element, boolean]> {
    const calls: Array<[Element, boolean]> = [];
    const define = (name: string, value: unknown) =>
      Object.defineProperty(HTMLElement.prototype, name, { value, configurable: true, writable: true }); // prettier-ignore
    define('popover', null);
    define('togglePopover', function (this: Element, open: boolean) {
      calls.push([this, open]);
    });
    return calls;
  }

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'popover');
    Reflect.deleteProperty(HTMLElement.prototype, 'togglePopover');
  });

  it('is a popover inside the chart, above a dialog and in the theme of the chart', () => {
    const calls = withPopovers();
    const el = mount();
    draw('bar', el);
    hover(marks(el)[0]);
    const [tooltip] = tooltips();
    expect(tooltip.parentElement).toBe(el);
    expect(tooltip.popover).toBe('manual');
    expect(calls).toEqual([[tooltip, false], [tooltip, true]]); // prettier-ignore
    el.remove();
    expect(tooltips()).toHaveLength(0);
  });

  it('scrolls with the page, next to its mark', () => {
    withPopovers();
    vi.stubGlobal('scrollX', 30);
    vi.stubGlobal('scrollY', 200);
    const tooltip = new TooltipManager(mount());
    tooltip.show('text', 90, 100);
    const { position, left, top } = tooltip.getElement()!.style;
    // Places in the page, not in the window
    expect([position, left, top]).toEqual(['absolute', '135px', '290px']);
  });

  it('is a child of the page where there are no popovers', () => {
    const el = mount();
    draw('bar', el);
    hover(marks(el)[0]);
    expect(tooltips()[0].parentElement).toBe(document.body);
  });

  it('stays on a small screen, and away with a mark that is scrolled out of view', () => {
    const box = { width: 265, height: 60, left: 0, top: 0 } as DOMRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(box);
    vi.stubGlobal('innerWidth', 320);
    vi.stubGlobal('innerHeight', 500);
    const el = mount();
    const at = (clientX: number, clientY: number) => {
      const tooltip = new TooltipManager(el);
      tooltip.show('text', clientX, clientY);
      const { left, top } = tooltip.getElement()!.style;
      return [left, top];
    };
    expect(at(90, 100)).toEqual(['10px', '90px']);
    expect(at(90, 4)).toEqual(['10px', '10px']);
    expect(at(-400, -100)).toEqual(['-385px', '-110px']);
  });
});

describe('options set to undefined', () => {
  const markup = (el: Element) => el.innerHTML.replace(/cyber-chart-\d+-/g, 'id-');

  it.each(TYPES)('%s draws its defaults', (type) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount();
    const chart = draw(type, el) as AnyChart & { options: Record<string, unknown> };
    const expected = markup(el);
    const { options } = chart;
    for (const [name, value] of Object.entries(options)) {
      if (name in OPTIONS[type] || name === 'animate') {
        continue;
      }
      draw(type, el, { [name]: undefined });
      expect(markup(el), name).toBe(expected);
      const group = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      for (const key of Object.keys(group)) {
        draw(type, el, { [name]: { [key]: undefined } });
        expect(markup(el), `${name}.${key}`).toBe(expected);
      }
    }
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('options set to NaN', () => {
  const NUMBERS: Record<ChartType, [on: object, names: string[]]> = {
    line: [{ showArea: true }, ['areaOpacity', 'pointRadius', 'lineWidth', 'maxPoints', 'width']],
    bar: [{}, ['borderRadius', 'barGap', 'groupGap']],
    donut: [{}, ['innerRadius', 'segmentGap', 'startAngle']],
    gauge: [{}, ['min', 'max', 'startAngle', 'endAngle', 'thickness', 'tickCount']],
    sparkline: [{ showArea: true }, ['areaOpacity', 'lineWidth']],
    heatmap: [{}, ['cellGap', 'cellRadius']],
    candlestick: [{}, []],
    treemap: [{}, ['tileGap']],
    sankey: [{}, ['nodeWidth', 'nodePadding', 'iterations']],
    timeline: [{}, ['barHeight', 'borderRadius']],
    radar: [{ showArea: true }, ['levels', 'areaOpacity', 'pointRadius', 'lineWidth']],
    scatter: [{}, ['pointRadius', 'maxRadius', 'maxPoints']],
  };
  const rows = TYPES.flatMap((type) => NUMBERS[type][1].map((name) => [type, name] as const));

  it.each(rows)('%s: %s has its default, and a warning says so', (type, name) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const [on] = NUMBERS[type];
    const markup = (options: object, change?: object) => {
      const el = mount();
      const chart = draw(type, el, { ...on, ...options });
      if (change) {
        chart.setOptions(change);
      }
      return el.innerHTML.replace(/[\w-]+-\d+-(?=\w)/g, 'id-');
    };
    const standard = markup({});
    expect(warn).not.toHaveBeenCalled();
    expect(markup({ [name]: NaN })).toBe(standard);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(name));
    expect(markup({ [name]: 1 }, { [name]: NaN })).toBe(standard);
  });
});

describe('names and values on the marks', () => {
  const yLabels = (el: Element) =>
    texts(el, '.cyber-chart__y-axis text, .cyber-chart__value-axis text');

  it('scales a line chart to the series it shows, like a bar chart', () => {
    const data = [
      { id: 'a', name: 'A', data: points },
      { id: 'b', name: 'B', data: [{ x: 'Apr', y: 9000 }], visible: false },
    ];
    for (const type of ['line', 'bar'] as const) {
      const el = mount();
      const chart = createChart(type, el, { ...quiet, data });
      expect(yLabels(el), type).toContain('30');
      // Its place on the category axis stays, so nothing moves when it is shown again
      expect(texts(el, 'text'), type).toContain('Apr');
      chart.setOptions({ data: data.map((series) => ({ ...series, visible: true })) });
      expect(yLabels(el), type).toContain('10K');
    }
  });

  it('writes the values of bars on them, in a colour that can be read there', () => {
    const draw = (orientation: 'vertical' | 'horizontal', valuePosition: 'inside' | 'center') => {
      const el = mount(500, 300);
      createChart('bar', el, {
        ...quiet,
        data: [{ x: 'a', y: 100 }, { x: 'b', y: -100 }, { x: 'c', y: 0.5 }], // prettier-ignore
        width: 500,
        orientation,
        valuePosition,
        showValues: true,
      });
      const bars = [...el.querySelectorAll('.cyber-chart__bar')];
      const labels = ['100', '-100', '0.5'].map((text) =>
        [...el.querySelectorAll('text[aria-hidden]')].find((t) => t.textContent === text)!
      );
      const [from, size] = orientation === 'vertical' ? ['y', 'height'] : ['x', 'width'];
      return labels.map((label, i) => {
        const start = Number(bars[i].getAttribute(from));
        const length = Number(bars[i].getAttribute(size));
        const at = (Number(label.getAttribute(from)) - start) / length;
        return { at, dark: label.getAttribute('style')!.includes('--color-bg-primary') };
      });
    };
    for (const orientation of ['vertical', 'horizontal'] as const) {
      const centred = draw(orientation, 'center');
      expect(centred[0].at).toBeCloseTo(0.5);
      expect(centred[1].at).toBeCloseTo(0.5);
      const inside = draw(orientation, 'inside');
      // Near the end of the bar, which is on the other side of zero for a negative value
      const ends = orientation === 'vertical' ? [0, 1] : [1, 0];
      expect(Math.abs(inside[0].at - ends[0])).toBeLessThan(0.3);
      expect(Math.abs(inside[1].at - ends[1])).toBeLessThan(0.3);
      expect(inside.map(({ dark }) => dark)).toEqual([true, true, false]);
      // A bar of no length has its value beside it
      expect(inside[2].at < 0 || inside[2].at > 1).toBe(true);
    }
  });

  it('keeps the values and ticks of horizontal bars inside the chart', () => {
    /** Left and right end of a text in the chart, with the glyph width the charts count on */
    const reach = (label: Element) => {
      const size = Number(label.getAttribute('font-size'));
      const width = (label.lastChild?.textContent ?? '').length * size * 0.6;
      const [, left] = /translate\((\S+?),/.exec(
        label.closest('g[transform]')!.getAttribute('transform')!
      )!;
      const share = { start: 0, middle: 0.5, end: 1 }[label.getAttribute('text-anchor')!]!;
      const start = Number(left) + Number(label.getAttribute('x')) - share * width;
      return [start, start + width];
    };
    const cases = [
      { data: [{ x: 'api', y: 10_000_000 }, { x: 'db', y: 4_000_000 }] }, // prettier-ignore
      { data: [{ x: 'api', y: -10_000_000 }, { x: 'db', y: 4_000_000 }] }, // prettier-ignore
      {
        data: [{ x: 'api', y: 100 }, { x: 'db', y: 50 }], // prettier-ignore
        xAxis: { formatLabel: (value: number | string) => `${value} requests` },
      },
    ];
    for (const options of cases) {
      const el = mount();
      createChart('bar', el, {
        ...quiet,
        ...options,
        orientation: 'horizontal',
        showValues: true,
      });
      const [first, second] = [...el.querySelectorAll('text[aria-hidden]')];
      for (const label of el.querySelectorAll('.cyber-chart__value-axis text, text[aria-hidden]')) {
        const [start, end] = reach(label);
        expect(start, label.textContent).toBeGreaterThanOrEqual(0);
        expect(end, label.textContent).toBeLessThanOrEqual(400);
      }
      // The longest bar has no room beside it, so its value is on it
      expect(first.getAttribute('style')).toContain('--color-bg-primary');
      if (options !== cases[1]) {
        expect(second.getAttribute('style')).toContain('--color-text-secondary');
      }
    }
  });

  it('leaves out a value that fits neither on its bar nor beside it', () => {
    const stack = [99, 1].map((y) => ({ id: `s${y}`, name: `S${y}`, data: [{ x: 'a', y }] }));
    const values = (el: Element) => texts(el, '.cyber-chart__bars > text');
    for (const sign of [1, -1]) {
      const el = mount();
      draw('bar', el, {
        orientation: 'horizontal',
        groupMode: 'stacked',
        showValues: true,
        xAxis: {
          formatLabel: (value: number) => `${Math.abs(value)} requests`,
          [sign > 0 ? 'max' : 'min']: sign * 100,
        },
        data: stack.map((s) => ({ ...s, data: [{ x: 'a', y: s.data[0].y * sign }] })),
      });
      expect(values(el)).toEqual(['99 requests']);
      hover(marks(el)[1]);
      expect(tooltips()[0].textContent).toContain('1');
      resetDocument();
    }
  });

  it('writes the names of donut segments on the ring where they fit', () => {
    const el = mount(400, 300);
    const data = [
      { label: 'Direct', value: 60 },
      { label: 'Search', value: 39 },
      { label: 'A name too long for so little', value: 1 },
    ];
    createChart('donut', el, { ...quiet, data, width: 400, labelPosition: 'inside' });
    const labels = texts(el, '.cyber-chart__label');
    expect(labels).toHaveLength(2);
    expect(labels[0]).toContain('Direct');
    expect(el.querySelector('.cyber-chart__labels')?.getAttribute('pointer-events')).toBe('none');
  });

  it('keeps the centre text of a donut inside the hole', () => {
    const size = (width: number) => {
      const el = mount(width, width);
      createChart('donut', el, {
        ...quiet,
        data: segments,
        width,
        height: width,
        showLabels: false,
        legend: { show: false },
        centerText: '1,234,567',
      });
      return Number(el.querySelector('.cyber-chart__center text')?.getAttribute('font-size'));
    };
    expect(size(500)).toBe(24);
    expect(size(180)).toBeLessThan(24);
    expect(size(180)).toBeGreaterThanOrEqual(10);
  });

  it('names the zone a gauge is in, and draws the names where there is room', () => {
    const thresholds = [
      { value: 60, label: 'Fine' },
      { value: 100, label: 'Hot' },
    ];
    const el = mount();
    const chart = createChart('gauge', el, { ...quiet, value: 40, thresholds });
    const svg = el.querySelector('svg')!;
    expect(texts(el, '.cyber-chart__threshold-label')).toEqual(['Fine', 'Hot']);
    expect(svg.getAttribute('aria-valuetext')).toBe('40 (Fine)');
    chart.update(90);
    expect(svg.getAttribute('aria-valuetext')).toBe('90 (Hot)');

    const small = mount(110, 110);
    createChart('gauge', small, { ...quiet, value: 40, thresholds, width: 110, height: 110 });
    expect(texts(small, '.cyber-chart__threshold-label')).toEqual([]);
  });

  it.each(['line', 'bar', 'candlestick', 'scatter'] as const)(
    'names the axes of a %s chart, inside it and clear of the legend',
    (type) => {
      for (const position of ['top', 'bottom'] as const) {
        const el = mount(400, 300);
        const two = [1, 2].map((n) => ({
          id: `${n}`,
          name: `Series ${n}`,
          data: [{ x: 1, y: n }, { x: 2, y: 5 }], // prettier-ignore
        }));
        const data = type === 'candlestick' ? sessions : two;
        createChart<ChartType>(type, el, {
          ...quiet,
          data,
          width: 400,
          height: 300,
          legend: { position },
          xAxis: { label: 'Month' },
          yAxis: { label: 'Requests' },
        } as unknown as ChartOptionsMap[ChartType]);
        const titles = [...el.querySelectorAll('.cyber-chart__axis-label')];
        expect(titles.map((title) => title.textContent)).toEqual(['Requests', 'Month']);
        const offset = (element: Element) => {
          let y = Number(element.getAttribute('y'));
          for (let up = element.closest('[transform]'); up; up = up.parentElement!.closest('[transform]')) {
            y += Number(up.getAttribute('transform')!.split(',')[1].replace(')', ''));
          }
          return y;
        }; // prettier-ignore
        const [top, bottom] = titles.map(offset);
        expect(top).toBeGreaterThanOrEqual(6);
        expect(bottom).toBeLessThanOrEqual(296);
        for (const entry of el.querySelectorAll('.cyber-chart__legend text')) {
          for (const y of [top, bottom]) {
            const apart = Math.abs(offset(entry) - y);
            expect(apart, `${type} ${position} ${entry.textContent}`).toBeGreaterThanOrEqual(11);
          }
        }
      }
    }
  );
});

describe('the tooltip that follows the pointer', () => {
  it('moves over the mark, and stays with one that took the focus', () => {
    const el = mount();
    createChart('bar', el, { ...quiet, data: points, tooltip: { followCursor: true } });
    const bar = el.querySelector('[data-item]')!;
    const at = (event: string, clientX: number) =>
      bar.dispatchEvent(new MouseEvent(event, { bubbles: true, clientX, clientY: 50 }));
    const left = () => document.querySelector<HTMLElement>('.cyber-chart-tooltip')!.style.left;
    at('mouseover', 40);
    const first = left();
    at('mousemove', 90);
    expect(parseFloat(left()) - parseFloat(first)).toBe(50);

    el.querySelector('svg')!.dispatchEvent(new MouseEvent('mouseleave'));
    (bar as SVGElement).focus();
    const focused = left();
    at('mousemove', 200);
    expect(left()).toBe(focused);
  });
});
