// @vitest-environment happy-dom
/**
 * Logarithmic value axes: `scale: 'log'`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BarChart } from '../src/charts/BarChart';
import { LineChart } from '../src/charts/LineChart';
import { ScatterChart } from '../src/charts/ScatterChart';
import { logExtent, logTicks, tickLabels } from '../src/charts/ticks';

import { markup, mount, numbers, resetDocument, texts } from './helpers/dom';

import type { DataPoint, ScatterPoint } from '../src/types';

const quiet = { animate: false, locale: 'en-US', glow: false } as const;
/** A plot of 300 by 300 pixels: 100 for each power of ten from 1 to 1000 */
const plain = {
  ...quiet,
  width: 300,
  height: 300,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
} as const;
const at = (ys: Array<number | null>): DataPoint[] => ys.map((y, x) => ({ x, y: y as number }));
const rounded = (el: Element, selector: string, attribute: string) =>
  numbers(el, selector, attribute).map(Math.round);
const ticks = (el: Element, axis = 'y-axis') => texts(el, `.cyber-chart__${axis} text`);

beforeEach(() => {
  resetDocument();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('ticks of a logarithmic axis', () => {
  it.each([
    [1, 1000, [1, 10, 100, 1000]],
    [1, 100, [1, 2, 5, 10, 20, 50, 100]],
    [50, 200, [50, 100, 200]],
    [0.001, 1, [0.001, 0.01, 0.1, 1]],
    // Every second or third power, on the same ones wherever the axis starts
    [1e-9, 1e9, [1e-9, 1e-6, 1e-3, 1, 1e3, 1e6, 1e9]],
    [1e-8, 1e9, [1e-6, 1e-3, 1, 1e3, 1e6, 1e9]],
    // Less than two steps: even ticks
    [20, 40, [20, 25, 30, 35, 40]],
    [1000, 1, [1, 10, 100, 1000]],
  ])('from %d to %d', (min, max, expected) => {
    expect(logTicks(min, max)).toEqual(expected);
  });

  it('survive the limits of a number', () => {
    for (const [min, max] of [
      [5e-324, 1.7e308],
      [1e308, 1.7e308],
      [1e-300, 2e-300],
    ]) {
      const [low, high] = logExtent(min, max, {});
      expect(low).toBeGreaterThan(0);
      expect(high).toBeLessThan(Infinity);
      const ticks = logTicks(low, high);
      expect(ticks.length).toBeGreaterThan(1);
      expect(ticks.every((tick) => tick > 0 && tick < Infinity)).toBe(true);
    }
    // The smallest numbers there are have no steps between them
    expect(logTicks(...logExtent(5e-324, 1e-323, {}))).toEqual([]);
  });

  it('are written with their own digits, and short where there is no room', () => {
    const write = (values: number[], room = 60) => tickLabels(values, room, 'en-US');
    expect(write([0.001, 0.01, 0.1, 1, 10])).toEqual(['0.001', '0.01', '0.1', '1', '10']);
    expect(write([0.001, 1, 1000])).toEqual(['0.001', '1', '1,000']);
    expect(write([0.01, 1])).toEqual(['0.01', '1']);
    expect(write([1e-30, 1e-28])).toEqual(['1E-30', '1E-28']);
    expect(write([1e-30, 1.2e-30, 1.4e-30])).toEqual(['1E-30', '1.2E-30', '1.4E-30']);
    expect(write([1, 1e3, 1e6, 1e9])).toEqual(['1', '1K', '1M', '1B']);
    expect(write([1e-9, 1e-6, 1e-3], 40)).toEqual(['1E-9', '1E-6', '1E-3']);
  });
});

describe('the range of a logarithmic axis', () => {
  it.each([
    [3, 800, {}, [2, 1000]],
    [1, 1000, {}, [1, 1000]],
    [70, 70, {}, [50, 100]],
    [100, 100, {}, [10, 1000]],
    [Infinity, -Infinity, {}, [1, 100]],
    [3, 800, { min: 0, max: -5 }, [2, 1000]],
    [3, 800, { min: 0.1, max: 5000 }, [0.1, 5000]],
    [3, 800, { min: 20 }, [20, 1000]],
    [3, 800, { min: 1000, max: 1 }, [1000, 1]],
  ])('of data from %d to %d with %o', (min, max, config, expected) => {
    expect(logExtent(min, max, config)).toEqual(expected);
  });
});

describe('LineChart', () => {
  const axis = { yAxis: { scale: 'log', min: 1, max: 1000 } } as const;

  it('gives every power of ten the same room', () => {
    const el = mount();
    new LineChart(el, { ...plain, ...axis, data: at([1, 10, 100, 1000]) });
    expect(rounded(el, '.cyber-chart__point', 'cy')).toEqual([300, 200, 100, 0]);
  });

  it('leaves zero and negative values out like missing ones', () => {
    const el = mount();
    const data = at([1, 10, 0, 100, -5, null, 1000, 10]);
    const chart = new LineChart(el, { ...plain, ...axis, data, showArea: true });
    expect(rounded(el, '.cyber-chart__point', 'cy')).toEqual([300, 200, 100, 0, 200]);
    const path = () => el.querySelector('.cyber-chart__line')!.getAttribute('d')!;
    expect(path().split('M')).toHaveLength(4);
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
    // The table still has every number
    expect(texts(el, 'tbody td')).toEqual(['1', '10', '0', '100', '-5', '', '1,000', '10']);
    chart.setOptions({ connectNulls: true });
    expect(path().split('M')).toHaveLength(2);
  });

  it('takes its range from the positive values, whatever min asks for', () => {
    const el = mount();
    const yAxis = { scale: 'log', min: 0 } as const;
    new LineChart(el, { ...quiet, yAxis, data: at([-1e6, 0, 3, 800]) });
    expect(ticks(el)).toEqual(['10', '100', '1,000']);
    expect(el.querySelector('desc')!.textContent).toContain('Logarithmic scale.');
  });

  it('draws annotations, a band from zero up to its end', () => {
    const el = mount();
    new LineChart(el, {
      ...plain,
      ...axis,
      data: at([1, 1000]),
      annotations: [
        { type: 'line', y: 10 },
        { type: 'band', y: [0, 100] },
        { type: 'line', y: 0 },
        { type: 'line', y: -4 },
      ],
    });
    const lines = [...el.querySelectorAll('.cyber-chart__annotation--line')];
    expect(lines.map((path) => path.getAttribute('d'))).toEqual(['M 0 200 L 300 200']);
    const [band] = el.querySelectorAll('.cyber-chart__annotation--band');
    expect([band.getAttribute('y'), band.getAttribute('height')].map(Number)).toEqual([100, 200]);
    // A threshold at zero does not pull the axis there
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });

  it('passes the ticks to formatLabel', () => {
    const el = mount();
    const formatLabel = (value: number | string) => `${value} Hz`;
    new LineChart(el, { ...quiet, yAxis: { scale: 'log', formatLabel }, data: at([1, 1000]) });
    expect(ticks(el)).toEqual(['1 Hz', '10 Hz', '100 Hz', '1000 Hz']);
  });

  it('is linear while the chart is stacked', () => {
    const el = mount();
    const data = [{ id: 'a', name: 'a', data: at([0, 40]) }];
    new LineChart(el, { ...quiet, yAxis: { scale: 'log' }, stacked: true, data });
    expect(ticks(el)).toEqual(['0', '10', '20', '30', '40']);
    expect(el.querySelector('desc')!.textContent).not.toContain('Logarithmic');
  });

  it.each([
    ['nothing', []],
    ['no positive value', [0, -1, -100]],
    ['one value', [100]],
    ['equal values', [7, 7, 7]],
    ['the limits', [5e-324, 1.7e308]],
    ['no values', [null, NaN]],
  ])('draws %s without NaN', (_name, values) => {
    const el = mount();
    new LineChart(el, { ...quiet, yAxis: { scale: 'log' }, showArea: true, data: at(values) });
    expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
    expect(ticks(el).length).toBeGreaterThan(1);
  });
});

describe('BarChart', () => {
  it('starts bars at the end of the axis, a power of ten below the smallest one', () => {
    const el = mount();
    const data = at([1, 10, 100, 0, -3]);
    new BarChart(el, { ...plain, yAxis: { scale: 'log' }, data });
    // From 0.1 to 100
    expect(rounded(el, '.cyber-chart__bar', 'height')).toEqual([100, 200, 300]);
    expect(rounded(el, '.cyber-chart__bar', 'y')).toEqual([200, 100, 0]);
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });

  it('is on the x axis of lying bars', () => {
    const el = mount();
    const options = { ...quiet, orientation: 'horizontal', data: at([1, 10, 100]) } as const;
    new BarChart(el, { ...options, xAxis: { scale: 'log' } });
    const [one, ten, hundred] = numbers(el, '.cyber-chart__bar', 'width');
    expect(ten).toBeCloseTo(one * 2);
    expect(hundred).toBeCloseTo(one * 3);
    expect(ticks(el, 'value-axis')).toEqual(['0.1', '1', '10', '100']);
  });

  it('is linear for stacked bars', () => {
    const el = mount();
    const data = [{ id: 'a', name: 'a', data: at([10, 100]) }];
    new BarChart(el, { ...plain, yAxis: { scale: 'log' }, groupMode: 'stacked', data });
    expect(rounded(el, '.cyber-chart__bar', 'height')).toEqual([30, 300]);
  });

  it.each([[[]], [[0, -1]], [[5]], [[5e-324, 1.7e308]]])('draws %o without NaN', (values) => {
    const el = mount();
    const yAxis = { scale: 'log' } as const;
    new BarChart(el, { ...quiet, yAxis, showValues: true, data: at(values) });
    expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe('ScatterChart', () => {
  const log = { scale: 'log', min: 1, max: 1000 } as const;
  const both = { ...plain, xAxis: log, yAxis: log };
  const spots = [1, 10, 100, 1000].map((x) => ({ x, y: 1000 / x }));

  it('can have it on both axes', () => {
    const el = mount();
    new ScatterChart(el, { ...both, data: spots });
    const places = [...el.querySelectorAll('.cyber-chart__marker')].map(
      (mark) =>
      // A circle starts at its left end
      mark.getAttribute('d')!.slice(1).split('a')[0].split(' ').map(Number) // prettier-ignore
    );
    expect(places).toEqual([[-5, 0], [95, 100], [195, 200], [295, 300]]); // prettier-ignore
  });

  it('leaves out points without a place, and keeps them in the table', () => {
    const el = mount();
    const data = [{ x: 0, y: 5 }, { x: 5, y: -5 }, ...spots];
    new ScatterChart(el, { ...quiet, xAxis: { scale: 'log' }, yAxis: { scale: 'log' }, data });
    expect(el.querySelectorAll('.cyber-chart__marker')).toHaveLength(4);
    expect(el.querySelectorAll('tbody tr')).toHaveLength(6);
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });

  it('gives a point without a place no say in the axes or the sizes of the others', () => {
    const draw = (extra: ScatterPoint[], axes: 'xAxis' | 'yAxis') => {
      const el = mount();
      const data = [{ x: 1, y: 1, size: 1 }, { x: 2, y: 2, size: 4 }, ...extra]; // prettier-ignore
      new ScatterChart(el, { ...quiet, [axes]: { scale: 'log' }, data });
      const marks = [...el.querySelectorAll('.cyber-chart__marker')];
      return [...marks.map((mark) => mark.getAttribute('d')), ticks(el, 'x-axis'), ticks(el)];
    };
    expect(draw([{ x: 1e6, y: 0, size: 1e4 }], 'yAxis')).toEqual(draw([], 'yAxis'));
    expect(draw([{ x: -3, y: 1e6, size: 1e4 }], 'xAxis')).toEqual(draw([], 'xAxis'));
  });

  it('keeps whole markers inside the plot, and its ticks apart', () => {
    const el = mount();
    new ScatterChart(el, {
      ...quiet,
      xAxis: { scale: 'log' },
      yAxis: { scale: 'log' },
      data: spots,
    });
    const starts = [...el.querySelectorAll('.cyber-chart__marker')].map((mark) =>
      parseFloat(mark.getAttribute('d')!.slice(1))
    );
    expect(Math.min(...starts)).toBeGreaterThan(0);
    expect(ticks(el, 'x-axis')).toEqual(['1', '10', '100', '1,000']);
    expect(ticks(el)).toEqual(['1', '10', '100', '1,000']);
  });

  it('fits the trend on the scales it is drawn on', () => {
    const el = mount();
    new ScatterChart(el, { ...both, showTrendLine: true, data: spots });
    // 1000 / x is a straight line there
    const [from, to] = el.querySelector('.cyber-chart__trend-line')!.getAttribute('d')!.slice(1).split('L'); // prettier-ignore
    expect([from, to]).toEqual(['0 0', '300 300']);
    expect(el.querySelector('desc')!.textContent).toContain('falling trend, R² 1.');
  });

  it('does not apply to dates', () => {
    const el = mount();
    const data = [1, 2, 3].map((day) => ({ x: new Date(2026, 0, day), y: day }));
    const linear = mount();
    new ScatterChart(el, { ...quiet, xAxis: { scale: 'log' }, data });
    new ScatterChart(linear, { ...quiet, data });
    const strip = (html: string) => html.replace(/cyber-chart-\d+/g, '');
    expect(strip(markup(el))).toBe(strip(markup(linear)));
  });

  it.each([[[]], [[{ x: -1, y: 0 }]], [[{ x: 5, y: 5 }]], [[{ x: 5e-324, y: 1.7e308 }]]])(
    'draws %o without NaN',
    (data) => {
      const el = mount();
      new ScatterChart(el, { ...quiet, xAxis: { scale: 'log' }, yAxis: { scale: 'log' }, data, showTrendLine: true }); // prettier-ignore
      expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
    }
  );
});
