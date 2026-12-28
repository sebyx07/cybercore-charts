// @vitest-environment happy-dom
/**
 * Defects of the line, bar and scatter charts, and of what they share: ticks, annotations.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { timeTicks } from '../src/charts/ticks';
import { XAxis } from '../src/charts/xAxis';
import { createChart, LineChart } from '../src/index';
import { textWidth } from '../src/utils/format';

import { markup, mount, numbers, resetDocument, texts } from './helpers/dom';

import type { AxisConfig, ChartEvent, DataPoint } from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const points = (...ys: number[]) => ys.map((y, x) => ({ x, y }));

beforeEach(resetDocument);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('ticks of a time axis when the clocks change', () => {
  const hours = (from: Date, to: Date) => timeTicks(Number(from), Number(to), 6, 'en-GB');

  it('names the hour that is skipped in spring once', () => {
    vi.stubEnv('TZ', 'Europe/Berlin');
    const ticks = hours(new Date(2026, 2, 29, 0), new Date(2026, 2, 29, 6));
    expect(ticks.map(({ text }) => text)).toEqual(
      ['29 Mar', '01:00', '03:00', '04:00', '05:00', '06:00'] // prettier-ignore
    );
  });

  it.each(['Europe/Berlin', 'America/New_York', 'Australia/Lord_Howe', 'UTC'])(
    'goes forward all year in %s',
    (zone) => {
      vi.stubEnv('TZ', zone);
      for (let day = 0; day < 365; day++) {
        const start = new Date(2026, 0, 1 + day);
        for (const length of [3, 6, 14, 40]) {
          const values = hours(start, new Date(2026, 0, 1 + day, length)).map(({ value }) => value);
          expect(values.length).toBeGreaterThan(2);
          expect(values.every((value, i) => i === 0 || value > values[i - 1])).toBe(true);
        }
      }
    }
  );
});

describe('the number of ticks asked for', () => {
  const asked = [Infinity, 1e9, NaN, -3, 0, 2.5];

  it.each(['line', 'bar', 'scatter', 'candlestick'] as const)(
    'never stops a %s chart, whatever it is',
    (type) => {
      const data = [1, 2, 3, 4].map((x) => ({
        x,
        y: x,
        open: x,
        high: x + 1,
        low: x - 1,
        close: x,
      }));
      for (const ticks of asked) {
        const el = mount();
        createChart(type, el, { ...quiet, data, xAxis: { ticks }, yAxis: { ticks } });
        expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
        // One tick may lie outside the axis
        const least = ticks <= 0 ? 0 : 2;
        const labels = texts(el, '.cyber-chart__tick-label');
        expect(labels.length, `${ticks}`).toBeGreaterThanOrEqual(least);
      }
    }
  );

  it('is the default for one that is no number', () => {
    const labels = (ticks?: number) => {
      const el = mount();
      const axis = ticks === undefined ? {} : { ticks };
      createChart('scatter', el, { ...quiet, data: points(1, 5, 9), xAxis: axis, yAxis: axis });
      return texts(el, '.cyber-chart__tick-label');
    };
    expect(labels(NaN)).toEqual(labels());
  });
});

describe('labels of annotations', () => {
  it('have a halo with round corners: pointed ones stick out of a "v" or a "1"', () => {
    const el = mount();
    const annotations = [{ type: 'line', y: 2, label: 'v1' }] as const;
    createChart('line', el, { ...quiet, data: points(1, 5), annotations: [...annotations] });
    const label = el.querySelector('.cyber-chart__annotation-label')!;
    expect(label.getAttribute('stroke-linejoin')).toBe('round');
  });
});

describe('ticks of a value axis', () => {
  /** The names left of the plot */
  const leftNames = '.cyber-chart__tick-label[text-anchor="end"]';
  const values = (el: Element) => texts(el, leftNames);
  const draw = (type: 'line' | 'bar', ys: number[], yAxis: AxisConfig = {}) => {
    const el = mount();
    createChart(type, el, { ...quiet, data: points(...ys), yAxis });
    return el;
  };

  it.each(['line', 'bar'] as const)(
    'name both ends and zero of a %s chart with mixed signs',
    (type) => {
      for (const [low, high] of [
        [-40, 80],
        [-0.4, 0.7],
        [-3, 11],
        [-1200, 300],
        [-7, 1],
      ]) {
        // prettier-ignore
        for (const ticks of [2, 3, 5, 8]) {
          const el = draw(type, [low, high], { ticks });
          const ys = numbers(el, leftNames, 'y');
          expect(Math.min(...ys), `${low} to ${high} in ${ticks}`).toBeCloseTo(0);
          expect(Math.max(...ys), `${low} to ${high} in ${ticks}`).toBeCloseTo(240);
          expect(values(el)).toContain('0');
        }
      }
    }
  );

  it.each(['line', 'bar'] as const)('are round on a fixed axis of a %s chart', (type) => {
    expect(values(draw(type, [0, 40], { min: -25, max: 75 }))).toEqual(['-20', '0', '20', '40', '60']); // prettier-ignore
    expect(values(draw(type, [0, 40], { min: 3, max: 43 }))).toEqual(['10', '20', '30', '40']);
  });

  it.each(['line', 'bar'] as const)('are there on a %s chart upside down', (type) => {
    const el = draw(type, [2, 8], { min: 10, max: 0 });
    expect(values(el)).toEqual(['0', '2', '4', '6', '8', '10']);
    const ys = numbers(el, leftNames, 'y');
    expect(ys[0]).toBeCloseTo(0);
    expect(ys.at(-1)).toBeCloseTo(240);
  });

  it('are there on a scatter chart that asks for few of them', () => {
    for (let low = 1; low < 60; low += 7) {
      for (const ticks of [1, 2]) {
        const el = mount();
        createChart('scatter', el, { ...quiet, data: points(low, low + 24), yAxis: { ticks } });
        expect(values(el).length, `${low} in ${ticks}`).toBeGreaterThan(0);
      }
    }
  });

  it('keep all digits of long numbers on a scatter chart', () => {
    const el = mount(900);
    const start = 1_234_567_890_123;
    const data = [0, 1, 2, 3, 4].map((i) => ({ x: start + i, y: i }));
    createChart('scatter', el, { ...quiet, width: 900, data });
    const named = texts(el, '.cyber-chart__x-axis .cyber-chart__tick-label');
    expect(named).toEqual(data.map(({ x }) => x.toLocaleString('en-US')));
  });
});

describe('values that no plot can hold', () => {
  it('leave the line of a fixed axis out, not in with Infinity', () => {
    const el = mount();
    const data = points(1, Number.MAX_VALUE, 2, -Number.MAX_VALUE, 3);
    createChart('line', el, { ...quiet, data, yAxis: { min: 0, max: 0.001 } });
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });
});

describe('linked charts with a fixed x axis', () => {
  it('follow the pointer to the nearest value on the axis, not to one beyond it', () => {
    const options = { ...quiet, syncGroup: 'fixed', width: 1000, padding: { left: 0, right: 0 } };
    const data = [0, 8, 11].map((x) => ({ x, y: x }));
    const el = mount(1000);
    const chart = new LineChart(el, { ...options, data, xAxis: { min: 0, max: 10 } });
    const other = new LineChart(mount(1000), { ...options, data });
    const svg = el.querySelector('svg')!;
    const box = new DOMRect(0, 0, 1000, 300);
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(box);
    svg.dispatchEvent(new MouseEvent('mousemove', { clientX: 995, bubbles: true }));
    expect(texts(document.body, '.cyber-chart-tooltip').join()).toContain('8');
    expect(texts(document.body, '.cyber-chart-tooltip').join()).not.toContain('11');
    chart.destroy();
    other.destroy();
  });
});

describe('names on an axis with little room', () => {
  const labels = (el: Element, anchor: string) =>
    [...el.querySelectorAll(`.cyber-chart__tick-label[text-anchor="${anchor}"]`)].map((name) => {
      const text = name.lastChild!.textContent!;
      return { text, at: (axis: 'x' | 'y') => Number(name.getAttribute(axis)), wide: textWidth(text, 11) }; // prettier-ignore
    });

  it.each(['line', 'bar', 'scatter'] as const)(
    'keep a line of text between the values of a low %s chart',
    (type) => {
      for (const scale of ['linear', 'log'] as const) {
        for (const top of [1, 4, 90, 1200, 1e6]) {
          const el = mount();
          createChart(type, el, { ...quiet, height: 105, data: points(1, top), yAxis: { scale } });
          const rows = labels(el, 'end').map(({ at }) => at('y')).sort((a, b) => a - b); // prettier-ignore
          expect(rows.length).toBeGreaterThan(0);
          rows.slice(1).forEach((y, i) => {
            expect(y - rows[i], `${scale} to ${top}`).toBeGreaterThanOrEqual(10);
          });
        }
      }
    }
  );

  it.each(['linear', 'log'] as const)(
    'do not run into each other under horizontal bars',
    (scale) => {
      for (const [locale, y] of [
        ['de-DE', 3e12],
        ['en-US', 2.5e-9],
        ['en-US', -4e9],
      ] as const) {
        // prettier-ignore
        const el = mount();
        const data = [{ x: 'Europe, Middle East and Africa', y }];
        createChart('bar', el, { ...quiet, locale, width: 320, data, orientation: 'horizontal', xAxis: { scale } }); // prettier-ignore
        const names = labels(el, 'middle');
        expect(names.length).toBeGreaterThan(1);
        names.slice(1).forEach(({ at, wide }, i) => {
          const gap = Math.abs(at('x') - names[i].at('x')) - (wide + names[i].wide) / 2;
          expect(gap, `${names.map(({ text }) => text).join(' | ')}`).toBeGreaterThanOrEqual(0);
        });
      }
    }
  );

  it('move in at the left edge of a bar chart, as they do at the right one', () => {
    const el = mount();
    const data = ['First quarter in the north', 'b', 'c', 'd', 'e', 'f'].map((x) => ({ x, y: 1 }));
    createChart('bar', el, { ...quiet, data, padding: { left: 20 }, yAxis: { show: false }, xAxis: { ticks: 2 } }); // prettier-ignore
    const [first] = labels(el, 'middle');
    expect(first.at('x') - first.wide / 2 + 20).toBeGreaterThanOrEqual(0);
  });
});

describe('values on stacked bars', () => {
  const stack = (ys: number[], orientation: 'vertical' | 'horizontal') => {
    const el = mount();
    const data = ys.map((y, i) => ({ id: `s${i}`, name: `S${i}`, data: [{ x: 'a', y }] }));
    createChart('bar', el, { ...quiet, data, orientation, groupMode: 'stacked', showValues: true });
    return [...el.querySelectorAll('.cyber-chart__bars > text')];
  };

  it.each(['vertical', 'horizontal'] as const)(
    'leave out what would run into the value before it: %s',
    (orientation) => {
      const shown = (...ys: number[]) => stack(ys, orientation).map((text) => text.textContent);
      expect(shown(40, 0, 30)).toEqual(['40', '30']);
      expect(shown(40, 1, 1, 30)).toEqual(['40', '30']);
      expect(shown(-40, -1, 30)).toEqual(['-40', '30']);
      expect(shown(40, 30, 20)).toEqual(['40', '30', '20']);
      // The first one of a stack has its place, however short its bar is
      expect(shown(0, 40)).toEqual(['0', '40']);
    }
  );
});

describe('names at the edge of a chart, in a font whose glyphs take whole pixels', () => {
  /** Hinted, JetBrains Mono gives the 6.6 pixels of a glyph 7 */
  const ends = (el: Element, selector: string) => {
    const moved = el.querySelector('.cyber-chart__axes')!.closest('[transform]')!;
    const left = Number(/translate\(([\d.]+)/.exec(moved.getAttribute('transform')!)![1]);
    return [...el.querySelectorAll(selector)].map((name) => {
      const text = name.lastChild!.textContent!;
      const [at, wide] = [left + Number(name.getAttribute('x')), [...text].length * 7];
      return name.getAttribute('text-anchor') === 'end'
        ? { text, from: at - wide, to: at }
        : { text, from: at - wide / 2, to: at + wide / 2 };
    });
  };
  const leftNames = '.cyber-chart__tick-label[text-anchor="end"]';
  const underNames = '.cyber-chart__tick-label[text-anchor="middle"]';
  const KINDS = ['line', 'scatter', 'bar', 'horizontal bar'] as const;
  const draw = (kind: (typeof KINDS)[number], name: string, options: object = {}) => {
    const el = mount();
    const lying = kind === 'horizontal bar';
    const type = lying ? 'bar' : kind;
    const orientation = lying ? { orientation: 'horizontal' } : {};
    const data = lying ? [{ x: name, y: 4 }] : points(3, 4);
    const yAxis = lying ? {} : { formatLabel: () => name };
    createChart(type, el, { ...quiet, ...orientation, data, yAxis, ...options });
    return el;
  };

  it.each(KINDS)('are inside, left of a %s chart', (kind) => {
    for (const width of [300, 640]) {
      for (let length = 1; length <= 40; length++) {
        const name = 'M'.repeat(length);
        const [{ text, from }] = ends(draw(kind, name, { width }), leftNames);
        expect(from, `${length} in ${width}`).toBeGreaterThanOrEqual(0);
        // What fits a third of the chart is whole, as before
        if (textWidth(name, 11) + 12 <= width / 3) {
          expect(text).toBe(name);
        }
      }
    }
  });

  it('are not shortened for it in a padding the page has set', () => {
    const [{ text }] = ends(draw('line', '$1234.00', { padding: { left: 65 } }), leftNames);
    expect(text).toBe('$1234.00');
  });

  it.each(['line', 'scatter', 'bar'] as const)('are inside, under a %s chart', (type) => {
    for (const step of [36e5, 864e5]) {
      const el = mount();
      const data = [0, 1, 2, 3, 4].map((i) => ({ x: new Date(+new Date(2026, 5, 1) + i * step), y: i })); // prettier-ignore
      const padding = { left: 20, right: 0 };
      createChart(type, el, { ...quiet, data, padding, yAxis: { showLabels: false } });
      const names = ends(el, underNames);
      expect(names.length).toBeGreaterThan(1);
      for (const { text, from, to } of names) {
        expect(from, text).toBeGreaterThanOrEqual(-0.01);
        expect(to, text).toBeLessThanOrEqual(400.01);
      }
    }
  });
});

describe('the same data again, as a React parent passes it with every render', () => {
  it.each(['line', 'bar'] as const)('does not play the entry of a %s chart again', (type) => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    const el = mount();
    const data = () => [{ id: 'a', name: 'A', data: points(1, NaN, 3) }];
    const chart = createChart(type, el, { locale: 'en-US', data: data() });
    const entering = () => /(opacity|stroke-dashoffset|transition): /.test(markup(el));
    expect(entering()).toBe(true);
    chart.setOptions({ data: data(), animate: true });
    expect(entering()).toBe(false);
    chart.setOptions({ data: [{ id: 'a', name: 'A', data: points(1, 2, 4) }] });
    expect(entering()).toBe(true);
    chart.setOptions({ data: data() });
    chart.update(data());
    expect(entering()).toBe(true);
  });

  it('is still what events and formatters get', () => {
    const el = mount();
    const data = (from: string) => [{ x: 1, y: 2, meta: { from } }];
    const chart = createChart('line', el, { ...quiet, data: data('old') });
    const heard = vi.fn<(meta: unknown) => void>();
    chart.on('pointClick', (event: ChartEvent<{ point: DataPoint }>) => heard(event.data.point.meta)); // prettier-ignore
    chart.setOptions({ data: data('new') });
    el.querySelector('.cyber-chart__point')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); // prettier-ignore
    expect(heard).toHaveBeenCalledWith({ from: 'new' });
  });
});

describe('the x axis of a line chart', () => {
  const axis = (...lists: Array<Array<DataPoint['x']>>) => {
    const series = lists.map((xs, i) => ({ id: `${i}`, name: `${i}`, data: xs.map((x) => ({ x, y: 1 })) })); // prettier-ignore
    const { values, places, half, ends } = new XAxis(series);
    return { values, places, half, ends };
  };

  it('is the same for data in order, out of order, repeated or without a place', () => {
    const inOrder = axis([-2, 0, 1.5, 9]);
    expect(inOrder).toEqual({ values: [-2, 0, 1.5, 9], places: [-2, 0, 1.5, 9], half: 0, ends: [-2, 9] }); // prettier-ignore
    expect(axis([9, 0, -2, 1.5])).toEqual(inOrder);
    expect(axis([-2, 0, 0, 1.5, 9], [-2, 1.5])).toEqual(inOrder);
    expect(axis([0, 9], [-2, 1.5])).toEqual(inOrder);
    expect(axis([-Infinity, -2, 0, NaN, 1.5, 9, Infinity])).toEqual(inOrder);
    expect(axis([-2, 0, 'nine', 1.5, 9])).toEqual(inOrder);
  });

  it('keeps names in their order, and has room for one without data', () => {
    const names = { values: ['b', 'a', 7], places: [0.5, 1.5, 2.5], half: 0.5, ends: [0, 3] };
    expect(axis(['b', 'a'], ['a', 7, 'b'])).toEqual(names);
    expect(axis()).toEqual({ values: [], places: [], half: 0.5, ends: [0, 1] });
    expect(axis([NaN])).toEqual(axis());
  });

  it('has ends without a finite number too', () => {
    expect(axis([Infinity])).toEqual({ values: [], places: [], half: 0, ends: [0, 1] });
  });
});

describe('a name among numbers on the x axis', () => {
  const data = [0, 'missing', 2].map((x, i) => ({ x, y: i }));
  const pieces = (connectNulls: boolean) => {
    const el = mount();
    new LineChart(el, { ...quiet, data, connectNulls });
    return el.querySelector('.cyber-chart__line')?.getAttribute('d')?.split('M').length;
  };

  it('breaks the line like a missing value, unless connectNulls is set', () => {
    expect(pieces(true)).toBe(2);
    expect(pieces(false)).toBeUndefined();
  });
});

describe('numbers at the limits', () => {
  it.each(['line', 'bar', 'scatter'] as const)('leave no NaN in a tiny %s chart', (type) => {
    for (const [width, height] of [
      [300, 40],
      [40, 300],
      [60, 60],
    ]) {
      // prettier-ignore
      for (const orientation of ['vertical', 'horizontal'] as const) {
        for (const scale of ['log', 'linear'] as const) {
          for (const data of [points(3, 0), points(1.7e308, 1e-300), points(1.7e308, -1.7e308)]) {
            const el = mount();
            createChart(type, el, { ...quiet, width, height, orientation, yAxis: { scale }, data });
            expect(markup(el)).not.toMatch(/NaN|Infinity|∞/);
          }
        }
      }
    }
  });
});

describe('the focus after new data', () => {
  it.each(['line', 'bar', 'scatter'] as const)('stays on its x value in a %s chart', (type) => {
    const el = mount();
    const at = (...x: number[]) => x.map((value) => ({ x: value, y: value * 2 }));
    const chart = createChart(type, el, { ...quiet, data: at(10, 20, 30) });
    const marks = () => [...el.querySelectorAll<SVGElement>('[data-item]')];
    marks()[1].focus();
    chart.update(at(5, 10, 20, 30).map(({ x, y }) => ({ x, y: y + 1 })));
    expect(marks().indexOf(document.activeElement as SVGElement)).toBe(2);
  });
});
