// @vitest-environment happy-dom
/**
 * Names left of the plot: the axis gets the room they need, up to a third of the chart.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createChart } from '../src/index';
import { textWidth } from '../src/utils/format';

import { mount, numbers, resetDocument, texts } from './helpers/dom';

import type { ChartType } from '../src/index';

const quiet = { animate: false, locale: 'en-US' } as const;
const NAME = 'text[text-anchor="end"].cyber-chart__tick-label';
const LONG = 'A name that is far too long for any chart of this size';
const gb = (value: number | string) => `${value} GB`;
const usd = (value: number | string) => `$${Number(value).toFixed(2)}`;
const months = [
  { x: 'Jan', y: 100 },
  { x: 'Feb', y: 150 },
];
const places = [
  { x: 1, y: 100 },
  { x: 2, y: 200 },
];
const sessions = [
  { x: new Date(2026, 0, 1), open: 41000, high: 43000, low: 40000, close: 42000 },
  { x: new Date(2026, 0, 2), open: 42000, high: 46000, low: 41000, close: 45000 },
];

/** Charts with an axis on the left, and a name on it that needs more than the default room */
const CASES: Array<[string, ChartType, object, string]> = [
  ['line', 'line', { data: months, yAxis: { formatLabel: gb } }, '150 GB'],
  ['bar', 'bar', { data: months, yAxis: { formatLabel: gb } }, '150 GB'],
  ['horizontal bar', 'bar', { orientation: 'horizontal', data: [{ x: 'Berlin', y: 4 }] }, 'Berlin'],
  ['scatter', 'scatter', { data: places, yAxis: { formatLabel: gb } }, '150 GB'],
  ['candlestick', 'candlestick', { data: sessions, formatValue: usd }, '$44000.00'],
];

/** Where the plot starts: the transform of the axes, or of the group they are in */
function plotLeft(el: Element): number {
  const moved = el.querySelector('.cyber-chart__axes')!.closest('[transform]')!;
  return Number(/translate\(([\d.]+)/.exec(moved.getAttribute('transform')!)![1]);
}

/** Text of a label as drawn, without its <title> */
const drawn = (label: Element) => label.lastChild!.textContent!;

/** Left edge of the longest name, in chart coordinates */
function namesStart(el: Element): number {
  const [x] = numbers(el, NAME, 'x');
  const widths = [...el.querySelectorAll(NAME)].map((name) => textWidth(drawn(name), 11));
  return plotLeft(el) + x - Math.max(...widths);
}

beforeEach(resetDocument);
afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each(CASES)('names left of a %s chart', (_, type, options, name) => {
  const draw = (extra: object = {}) => {
    const el = mount();
    createChart(type, el, { ...quiet, ...options, ...extra } as never);
    return el;
  };

  it('are written in full at the default size, inside the chart', () => {
    const el = draw();
    expect([...el.querySelectorAll(NAME)].map(drawn)).toContain(name);
    expect(namesStart(el)).toBeGreaterThanOrEqual(0);
  });

  it('take their room from the plot, not from the right edge', () => {
    const el = draw();
    expect(plotLeft(el) + Math.max(...numbers(el, '.cyber-chart__axes line', 'x2'))).toBeCloseTo(
      380,
      1
    );
  });

  it('are cut to a padding the page has chosen', () => {
    expect(plotLeft(draw({ padding: { left: 30 } }))).toBe(30);
  });
});

describe('room of an axis', () => {
  const bars = (name: string, extra: object = {}) => {
    const el = mount();
    const data = [{ x: name, y: 4 }];
    const chart = createChart('bar', el, { ...quiet, orientation: 'horizontal', data, ...extra });
    return { el, chart };
  };

  it('ends at a third of the chart: there a name is cut, and whole in its title', () => {
    const { el } = bars(LONG);
    expect(plotLeft(el)).toBeCloseTo(400 / 3, 0);
    const name = el.querySelector(NAME)!;
    expect(drawn(name)).toMatch(/^A name th.*…$/);
    expect(name.querySelector('title')!.textContent).toBe(LONG);
    expect(namesStart(el)).toBeGreaterThanOrEqual(0);
  });

  it('writes large numbers the way each language shortens them, never as 5E4', () => {
    const largest = (locale: string, y: number, options: object = {}) => {
      const el = mount();
      createChart('line', el, { ...quiet, locale, data: [{ x: 'Jan', y }], ...options });
      return [...el.querySelectorAll(NAME)].map(drawn).at(-1);
    };
    expect(largest('de-DE', 45_000)).toBe('50.000');
    expect(largest('de-DE', 2_500_000)).toMatch(/^2,5\sMio\.$/);
    expect(largest('de-DE', -1_250_000)).toBe('0');
    expect(largest('en-US', 2_500_000)).toBe('2.5M');
    for (const locale of ['de', 'es', 'pt-BR', 'it', 'ro', 'pl', 'ru', 'nl', 'tr', 'cs', 'hi-IN']) {
      for (const y of [45_000, 450_000, 2_500_000, 1_250_000_000]) {
        expect(largest(locale, y)).not.toMatch(/[EЕ]\d|…/);
      }
    }
    // Room that the page has set does not grow: there the shortest form that fits
    expect(largest('de-DE', 2_500_000, { padding: { left: 45 } })).toBe('2,5E6');
  });

  it.each([
    ['bar', 50],
    ['candlestick', 60],
  ] as const)('is the padding the page has set, the default of a %s chart too', (type, left) => {
    const el = mount();
    const data = type === 'bar' ? [{ x: LONG, y: 4 }] : sessions;
    const wide = { orientation: 'horizontal', yAxis: { formatLabel: () => LONG } };
    const chart = createChart(type, el, { ...quiet, ...wide, data, padding: { left } } as never);
    expect(plotLeft(el)).toBe(left);
    chart.setOptions({ padding: { right: 5 } });
    expect(plotLeft(el)).toBeGreaterThan(left);
  });

  it('is the padding while the names fit, or are not drawn', () => {
    expect(plotLeft(bars('db').el)).toBe(50);
    expect(plotLeft(bars(LONG, { yAxis: { showLabels: false } }).el)).toBe(50);
    expect(plotLeft(bars(LONG, { yAxis: { show: false } }).el)).toBe(50);
  });

  it('goes back when the names get short', () => {
    const { el, chart } = bars('A long name');
    expect(plotLeft(el)).toBeGreaterThan(50);
    chart.update([{ x: 'db', y: 4 }]);
    expect(plotLeft(el)).toBe(50);
  });

  it('does not reach into a legend on the left', () => {
    const data = ['Requests', 'Errors'].map((id) => ({ id, name: id, data: [{ x: LONG, y: 4 }] }));
    const { el } = bars('', { width: 600, legend: { position: 'left' }, data });
    const legendEnds = [...el.querySelectorAll('.cyber-chart__legend-text')].map(
      (text) => Number(text.getAttribute('x')) + textWidth(drawn(text), 11)
    );
    expect(legendEnds).toHaveLength(2);
    expect(namesStart(el)).toBeGreaterThanOrEqual(Math.max(...legendEnds));
  });

  it('moves the line with the axis while data streams in', () => {
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
      run(0);
      return 1;
    });
    const el = mount();
    const yAxis = { formatLabel: gb };
    const chart = createChart('line', el, { ...quiet, data: [{ x: 0, y: 5 }], yAxis });
    expect(plotLeft(el)).toBe(50);
    chart.append({ x: 1, y: 5000 });
    expect(plotLeft(el)).toBeGreaterThan(50);
    expect(texts(el, NAME)).toContain('5000 GB');
    const [series, axes] = ['series', 'axes'].map((part) =>
      el.querySelector(`.cyber-chart__${part}`)!.getAttribute('transform')
    );
    expect(series).toBe(axes);
  });
});

describe('names under a line chart', () => {
  const UNDER = 'text[text-anchor="middle"].cyber-chart__tick-label';
  const days = (count: number) =>
    Array.from({ length: count }, (_, day) => ({ x: new Date(2026, 0, 1 + day), y: day }));
  const draw = (options: object) => {
    const el = mount();
    createChart('line', el, { ...quiet, ...options } as never);
    const names = [...el.querySelectorAll(UNDER)];
    const spans = names.map((name) => {
      const centre = plotLeft(el) + Number(name.getAttribute('x'));
      const half = textWidth(drawn(name), 11) / 2;
      return [centre - half, centre + half];
    });
    return { names: names.map(drawn), spans };
  };

  it('keeps grid positions independent of label formatting and visibility', () => {
    const data = days(5);
    const formatLabel = vi.fn(() => LONG);
    const grid = (showLabels: boolean, format?: typeof formatLabel) => {
      const el = mount();
      createChart('line', el, { ...quiet, data, xAxis: { formatLabel: format, showLabels } });
      return numbers(el, '.cyber-chart__x-axis .cyber-chart__grid-line', 'x1');
    };
    // Before the restored change, the default dates drew only the first, third and fifth grid.
    const baseline = grid(true);
    expect(baseline).toEqual([0, 165, 330]);
    const visible = grid(true, formatLabel);
    expect(formatLabel).toHaveBeenCalled();
    formatLabel.mockClear();
    expect(grid(false, formatLabel)).toEqual(visible);
    expect(formatLabel).not.toHaveBeenCalled();
    expect(visible).toEqual(baseline);
  });

  it.each([2, 5, 14, 60, 400])('are whole dates, apart from each other (%i days)', (count) => {
    const { names, spans } = draw({ data: days(count) });
    expect(names.length).toBeGreaterThan(1);
    expect(names.join()).not.toContain('…');
    spans.slice(1).forEach(([start], i) => expect(start).toBeGreaterThan(spans[i][1]));
  });

  it.each([
    ['dates', (hour: number) => new Date(2026, 0, 1, hour)],
    ['numbers', (hour: number) => hour],
  ])('are spread over the axis when each series has its own x values (%s)', (_, at) => {
    const data = [0, 1, 2, 3, 4].map((sensor) => ({
      id: `s${sensor}`,
      name: `Sensor ${sensor}`,
      data: Array.from({ length: 100 }, (__, day) => ({ x: at(day * 24 + sensor), y: day })),
    }));
    const { spans } = draw({ data });
    expect(spans.length).toBeGreaterThan(2);
    spans.slice(1).forEach(([start], i) => expect(start).toBeGreaterThan(spans[i][1]));
    expect(spans.at(-1)![1]).toBeGreaterThan(250);
  });

  const dates = (...at: string[]) => at.map((day, y) => ({ x: new Date(`${day}T00:00`), y }));
  const many = Array.from({ length: 40 }, (_, i) => `2026-0${1 + (i % 9)}-${10 + (i % 19)}`);
  it.each([
    ['two close at the start', dates('2026-01-01', '2026-01-02', '2026-12-31'), {}, 2],
    ['two close at the end', dates('2026-01-01', '2026-11-20', '2026-12-31'), {}, 2],
    ['anywhere in the year', dates(...many), {}, 3],
    [
      'little data on a long axis',
      days(5),
      { min: +new Date(2020, 0), max: +new Date(2030, 0) },
      1,
    ],
    ['numbers', [0, 1, 2, 900, 1000].map((x) => ({ x, y: 1 })), { formatLabel: String }, 3],
    ['long names', [0, 1, 40, 55, 100].map((x) => ({ x, y: 1 })), { formatLabel: gb }, 2],
  ])('are apart from each other at uneven distances: %s', (_, data, xAxis, least) => {
    const { spans } = draw({ data, xAxis });
    expect(spans.length).toBeGreaterThanOrEqual(least);
    spans.slice(1).forEach(([start], i) => expect(start).toBeGreaterThan(spans[i][1]));
  });

  it('name what a fixed axis shows, and nothing beyond it', () => {
    const data = [0, 1, 2, 100, 101].map((x) => ({ x, y: 1 }));
    expect(draw({ data, xAxis: { min: 100, max: 101 } }).names).toEqual(['100', '101']);
    expect(draw({ data, xAxis: { max: 2 } }).names).toEqual(['0', '1', '2']);
    // A range turned round is an axis that runs from right to left
    expect(draw({ data, xAxis: { min: 101, max: 100 } }).names).toEqual(['100', '101']);
    expect(draw({ data, xAxis: { min: 50, max: 60 } }).names).toEqual([]);
  });

  it('stay evenly spaced when the last one moves in at the edge', () => {
    const { names } = draw({ width: 400, data: days(5) });
    expect(names).toEqual([1, 3, 5].map((day) => `Jan ${day}, 2026`));
  });

  it('are as many as before where every date fits', () => {
    const { names } = draw({ width: 600, data: days(5) });
    expect(names).toEqual([1, 2, 3, 4, 5].map((day) => `Jan ${day}, 2026`));
  });

  it('stay inside the chart at both ends', () => {
    const formatLabel = (x: number) => `node number ${x}`;
    for (const options of [{ data: days(5) }, { data: places, xAxis: { formatLabel } }]) {
      const { spans } = draw(options);
      expect(Math.min(...spans.flat())).toBeGreaterThanOrEqual(0);
      expect(Math.max(...spans.flat())).toBeLessThanOrEqual(400);
    }
  });
});
