// @vitest-environment happy-dom
/**
 * Stacked areas of the line chart: `stacked`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LineChart } from '../src/charts/LineChart';

import { markup, mount, numbers, resetDocument, texts } from './helpers/dom';

import type { DataPoint, DataSeries, LineChartOptions } from '../src/types';

const quiet = { animate: false, locale: 'en-US', glow: false } as const;
/** A plot of 100 pixels for the values from 0 to 100, and 10 pixels for each x from 0 to 30 */
const plain = {
  ...quiet,
  width: 300,
  height: 100,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  legend: { show: false },
  xAxis: { min: 0, max: 30 },
  yAxis: { min: 0, max: 100 },
} as const;

const line = (name: string, data: DataPoint[]): DataSeries => ({ id: name, name, data });
const at = (xs: DataPoint['x'][], ys: Array<number | null>): DataPoint[] =>
  xs.map((x, i) => ({ x, y: ys[i] as number }));

function draw(data: DataSeries[], options: Partial<LineChartOptions> = {}) {
  const el = mount();
  const chart = new LineChart(el, { ...plain, stacked: true, data, ...options });
  return { el, chart };
}

const groups = (el: Element) => [...el.querySelectorAll('[data-series-id]')];
/** Vertical positions of the points of a series */
const heights = (el: Element, series: number) =>
  numbers(groups(el)[series], '.cyber-chart__point', 'cy').map(Math.round);
/** The corners of the line of a series, as "x y" */
const corners = (el: Element, series: number) =>
  (groups(el)[series].querySelector('.cyber-chart__line')?.getAttribute('d') ?? '')
    .split(/[ML]/)
    .slice(1)
    .map((corner) => corner.trim().split(' ').map(Number).map(Math.round).join(' '));
const tooltip = () => document.querySelector('[role="tooltip"]')!.textContent;
const hover = (el: Element) => el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

beforeEach(resetDocument);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('stacked: true', () => {
  it('puts every line on top of the one before it, and grows the axis to the total', () => {
    const data = [line('a', at([0, 10], [10, 20])), line('b', at([0, 10], [30, 5]))];
    const { el, chart } = draw(data);
    expect(heights(el, 0)).toEqual([90, 80]);
    expect(heights(el, 1)).toEqual([60, 75]);
    chart.setOptions({ yAxis: {}, padding: {}, height: 300 });
    expect(texts(el, '.cyber-chart__y-axis text').at(-1)).toBe('40');
  });

  it('fills the band between two lines, without showArea', () => {
    const { el } = draw([line('a', at([0, 10], [10, 20])), line('b', at([0, 10], [30, 5]))]);
    const area = groups(el)[1].querySelector('.cyber-chart__area-fill')!;
    // The upper edge down to the floor, and the lower edge down to the floor
    expect(area.getAttribute('d')).toBe(
      'M 0 60 L 100 75 L 100 100 L 0 100 Z M 0 90 L 100 80 L 100 100 L 0 100 Z'
    );
    expect(area.getAttribute('fill-rule')).toBe('evenodd');
  });

  it('ends the band at the edge of the plot when only its lower side is beyond a fixed axis', () => {
    const cut = (el: Element, series: number) =>
      ['line', 'area-fill'].map((part) =>
        groups(el)[series].querySelector(`.cyber-chart__${part}`)!.hasAttribute('clip-path')
      );
    for (const sign of [1, -1]) {
      const data = [2, 6].map((y, i) => line(`${i}`, at([0, 10], [y * sign, y * sign])));
      const [min, max] = [5 * sign, 10 * sign].sort((a, b) => a - b);
      const { el, chart } = draw(data, { yAxis: { min, max } });
      // Line and fill of the lower series are beyond it, of the upper one only the fill
      expect([cut(el, 0), cut(el, 1)]).toEqual([[true, true], [false, true]]); // prettier-ignore
      expect(el.querySelectorAll('clipPath')).toHaveLength(1);
      chart.setOptions({ yAxis: { min: -10, max: 10 } });
      expect([cut(el, 0), cut(el, 1)]).toEqual([[false, false], [false, false]]); // prettier-ignore
    }
  });

  it('passes between the points of a series where only others have one', () => {
    const { el } = draw([
      line('a', at([0, 10, 20], [10, 20, 40])),
      line('b', at([5, 15, 25], [10, 10, 10])),
    ]);
    // a is 15 high at 5, 30 at 15, and has ended at 25
    expect(corners(el, 0)).toEqual(['0 90', '50 85', '100 80', '150 70', '200 60']);
    expect(heights(el, 0)).toEqual([90, 80, 60]);
    expect(corners(el, 1)).toEqual(['50 75', '100 70', '150 60', '200 50', '250 90']);
    expect(heights(el, 1)).toEqual([75, 60, 90]);
  });

  it('counts a missing value as nothing and breaks its own line, unless connectNulls is set', () => {
    const data = [
      line('a', at([0, 10, 20, 30], [10, null, 10, 10])),
      line('b', at([0, 10, 20, 30], [20, 20, 20, 20])),
    ];
    const { el, chart } = draw(data);
    expect(corners(el, 0)).toEqual(['0 90', '200 90', '300 90']);
    expect(corners(el, 1)).toEqual(['0 70', '100 80', '200 70', '300 70']);
    chart.setOptions({ connectNulls: true });
    expect(corners(el, 0)).toEqual(['0 90', '100 90', '200 90', '300 90']);
    expect(heights(el, 0)).toHaveLength(3);
    expect(heights(el, 1)).toEqual([70, 70, 70, 70]);
  });

  it('stacks negative values downwards from zero', () => {
    const { el } = draw(
      [
        line('a', at([0, 10], [20, 20])),
        line('b', at([0, 10], [-10, 0])),
        line('c', at([0, 10], [-30, 40])),
      ],
      { yAxis: { min: -50, max: 50 } }
    );
    // 50 is zero. The zero of b stays on its side
    expect(heights(el, 0)).toEqual([30, 30]);
    expect(heights(el, 1)).toEqual([60, 50]);
    expect(heights(el, 2)).toEqual([90, -10].slice(0, 1));
  });

  it('leaves out a hidden series, and keeps the colours of the others', () => {
    const data = [line('a', at([0], [10])), line('b', at([0], [30])), line('c', at([0], [5]))];
    data[1].visible = false;
    const { el } = draw(data);
    expect(groups(el).map((group) => group.getAttribute('data-series-id'))).toEqual(['a', 'c']);
    expect(heights(el, 1)).toEqual([85]);
  });

  it('works on names and dates', () => {
    const names = draw([line('a', at(['x', 'y'], [10, 10])), line('b', at(['y', 'z'], [20, 20]))]);
    expect(heights(names.el, 1)).toEqual([70, 80]);
    const [one, two] = [new Date(2026, 0, 1), new Date(2026, 0, 2)];
    const dates = draw([line('a', at([one, two], [10, 10])), line('b', at([two], [20]))], {
      xAxis: {},
    });
    expect(heights(dates.el, 1)).toEqual([70]);
  });

  it('says the value and the total, in the tooltip and in the table', () => {
    const data = [
      line('a', at(['Jan', 'Feb'], [1000, 20])),
      line('b', at(['Jan', 'Feb'], [234.5, null])),
    ];
    const { el } = draw(data, { yAxis: {} });
    hover(el.querySelectorAll('.cyber-chart__point')[0]);
    expect(tooltip()).toBe('aJan: 1,000Total: 1,234.5');
    expect(texts(el, 'thead th')).toEqual(['Label', 'a', 'b', 'Total']);
    expect(texts(el, 'tbody td')).toEqual(['1,000', '234.5', '1,234.5', '20', '', '20']);
    expect(el.querySelector('title')!.textContent).toBe('Stacked area chart');
  });

  it.each([
    ['linear', '≈ 5', '6'],
    ['stepAfter', '≈ 0', '1'],
    ['stepBefore', '≈ 10', '11'],
    ['step', '≈ 0', '1'],
  ] as const)('counts a series with %s lines where its line is', (interpolation, part, total) => {
    const data = [line('a', at([0, 10], [0, 10])), line('b', at([interpolation === 'step' ? 4 : 5], [1]))]; // prettier-ignore
    const { el } = draw(data, { interpolation });
    expect(texts(el, 'tbody tr:last-child td')).toEqual([part, '1', total]);
  });

  it('shows the point that counts on a linked chart, when there are two at one x value', () => {
    const data = [line('a', at([0, 1, 1], [1, 10, 20])), line('b', at([0, 1], [1, 5]))];
    const { el, chart } = draw(data, { syncGroup: 'twice' });
    chart.showLinkedX(1);
    expect(tooltip()).toBe('a1: 20b1: 5Total: 25');
    const marks = [...el.querySelectorAll('.cyber-chart__cursor--point')];
    expect(marks.map((mark) => mark.getAttribute('d')!.split(' ')[2])).toEqual(['73', '68']);
  });

  it('says the total once for linked charts, and lifts their marks', () => {
    const data = [line('a', at([0, 10], [10, 20])), line('b', at([0, 10], [30, 5]))];
    const first = draw(data, { syncGroup: 'stack' });
    const second = draw(data, { syncGroup: 'stack' });
    hover(first.el.querySelectorAll('.cyber-chart__point')[0]);
    const tips = [...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent);
    expect(tips.sort()).toEqual(['a0: 10Total: 40', 'a0: 10b0: 30Total: 40']);
    const marks = [...second.el.querySelectorAll('.cyber-chart__cursor--point')];
    // A diamond starts 7 pixels above its point
    expect(marks.map((mark) => mark.getAttribute('d')!.split(' ')[2])).toEqual(['83', '53']);
    first.chart.destroy();
    second.chart.destroy();
  });

  it('leaves the text of a custom formatter alone', () => {
    const { el } = draw([line('a', at([0], [10]))], {
      tooltip: { formatter: (point) => `y=${point.y}` },
    });
    hover(el.querySelector('.cyber-chart__point')!);
    expect(tooltip()).toBe('y=10');
  });

  it('keeps the edges of neighbours together when it thins long series', () => {
    const xs = Array.from({ length: 3000 }, (_, i) => i / 100);
    const wave = (k: number) => xs.map((x) => 10 + 8 * Math.sin(x * k + k));
    const { el } = draw([line('a', at(xs, wave(9))), line('b', at(xs, wave(4)))], {
      maxPoints: 200,
    });
    const area = groups(el)[1].querySelector('.cyber-chart__area-fill')!.getAttribute('d')!;
    const below = groups(el)[0].querySelector('.cyber-chart__line')!.getAttribute('d')!;
    expect(area).toContain(` Z ${below} L`);
    expect(corners(el, 0).length).toBeLessThanOrEqual(200);
    expect(corners(el, 0).length).toBeGreaterThan(50);
  });

  it('streams', () => {
    const { el, chart } = draw([line('a', at([0, 10], [10, 20])), line('b', at([0, 10], [30, 5]))]);
    chart.append({ x: 20, y: 50 }, { series: 'a' });
    chart.append({ x: 20, y: 10 }, { series: 'b' });
    chart.toSVG();
    expect(heights(el, 0)).toEqual([90, 80, 50]);
    expect(heights(el, 1)).toEqual([60, 75, 40]);
  });

  it.each([
    ['nothing', []],
    ['an empty series', [line('a', [])]],
    ['one point', [line('a', at([5], [5]))]],
    ['no values', [line('a', at([1, 2], [NaN, null])), line('b', at([1, 2], [Infinity, 1]))]],
    ['zeros', [line('a', at([1, 2], [0, 0])), line('b', at([1, 2], [0, 0]))]],
    ['no place', [line('a', at([NaN, new Date(NaN), 1], [1, 2, 3])), line('b', at([1], [1]))]],
    ['opposites', [line('a', at([1, 2], [5, -5])), line('b', at([1, 2], [-5, 5]))]],
    ['large numbers', [line('a', at([1, 2], [1e308, 1])), line('b', at([1, 2], [1e308, 1]))]],
  ] as Array<[string, DataSeries[]]>)('draws %s without NaN', (_name, data) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const stacked of [true, 'percent'] as const) {
      const { el } = draw(data, { stacked, yAxis: {}, xAxis: {}, interpolation: 'smooth' });
      expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
    }
  });
});

describe('the table of a stack', () => {
  it('marks what a series counts with between its points, so the row adds up', () => {
    const a = line('a', at([0, 1, 2], [10, 10, 10]));
    const { el } = draw([a, line('b', at([0, 2], [4, 6])), line('c', at([1, 2], [null, 1]))]);
    const rows = [...el.querySelectorAll('tbody tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent)
    );
    expect(rows).toEqual([
      ['0', '10', '4', '', '14'],
      ['1', '10', '≈ 5', '', '15'],
      ['2', '10', '6', '1', '17'],
    ]);
  });
});

describe('a missing value in the table of a stack', () => {
  const data = [line('a', at([0, 1, 2], [10, 10, 10])), line('b', at([0, 1, 2], [4, null, 6]))];
  const row = (options: Partial<LineChartOptions>) =>
    texts(draw(data, options).el, 'tbody tr:nth-child(2) td');

  it('is filled in where the line goes on, and empty where it breaks', () => {
    expect(row({ connectNulls: true })).toEqual(['10', '≈ 5', '15']);
    expect(row({})).toEqual(['10', '', '10']);
  });
});

describe("stacked: 'percent'", () => {
  it('fills the axis with shares, which sum up to exactly 100', () => {
    const values = [0.07, 0.1, 0.2, 0.7];
    const { el } = draw(
      values.map((value, i) => line(`s${i}`, at([0, 10], [value, 3 * value]))),
      { stacked: 'percent', yAxis: {}, padding: {}, height: 300 }
    );
    expect(texts(el, '.cyber-chart__y-axis text')).toEqual([
      '0%',
      '20%',
      '40%',
      '60%',
      '80%',
      '100%',
    ]);
    expect(heights(el, 3)[0]).toBe(heights(el, 3)[1]);
  });

  it('ends below the names of the legend', () => {
    const data = [line('a', at([0, 1], [1, 2])), line('b', at([0, 1], [2, 1]))];
    const { el } = draw(data, { stacked: 'percent', legend: {}, padding: {}, yAxis: {} });
    const group = groups(el)[1];
    const top = Number(/, (\d+)/.exec(group.getAttribute('transform')!)![1]) + heights(el, 1)[0];
    const [legend] = numbers(el, '.cyber-chart__legend-text', 'y');
    expect(top - legend).toBeGreaterThanOrEqual(12);
  });

  it('says the value, its share and the total', () => {
    const { el } = draw([line('a', at(['Jan'], [30])), line('b', at(['Jan'], [55]))], {
      stacked: 'percent',
    });
    const [mark] = el.querySelectorAll('.cyber-chart__point');
    hover(mark);
    expect(tooltip()).toBe('aJan: 30 (35.3%)Total: 85');
    expect(mark.getAttribute('aria-label')).toBe('a, Jan: 30 (35.3%)');
  });

  it('passes percent to formatLabel, and counts negative values by their size', () => {
    const { el } = draw([line('a', at([0, 1], [30, 30])), line('b', at([0, 1], [-10, -10]))], {
      stacked: 'percent',
      yAxis: { formatLabel: (value) => `<${value}>` },
      padding: {},
      height: 300,
    });
    const names = texts(el, '.cyber-chart__y-axis text');
    expect([names[0], names.at(-1)]).toEqual(['<-40>', '<80>']);
  });
});
