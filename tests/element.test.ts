// @vitest-environment happy-dom
/**
 * The <cyber-chart> custom element.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LineChart } from '../src/charts/LineChart';
import { defineCyberChart } from '../src/element';

import { resetDocument } from './helpers/dom';

import type { CyberChartData, CyberChartElement } from '../src/element';
import type { ChartType } from '../src/index';
import type { DataPoint } from '../src/types';

const POINTS: DataPoint[] = [
  { x: 'Jan', y: 4 },
  { x: 'Feb', y: 9 },
];
const quiet = { animate: false };
const settled = () => Promise.resolve();

const errors = vi.fn<(...message: unknown[]) => void>();

beforeAll(() => defineCyberChart());

beforeEach(() => {
  resetDocument();
  errors.mockClear();
  vi.spyOn(console, 'error').mockImplementation(errors);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

/** Adds markup to the page, as the HTML parser does */
function html(markup: string): CyberChartElement {
  document.body.innerHTML = markup;
  return document.body.querySelector('cyber-chart')!;
}

const count = (el: Element, selector: string) => el.querySelectorAll(selector).length;

/** Every form of data a chart type takes. A new type does not compile until it is here */
const SHAPES: { [K in ChartType]: Array<CyberChartData<K>> } = {
  line: [POINTS, [{ id: 's', name: 'S', data: POINTS }]],
  bar: [POINTS, [{ id: 's', name: 'S', data: POINTS }]],
  donut: [[{ label: 'a', value: 1 }]],
  gauge: [40],
  sparkline: [[1, 5, 2]],
  timeline: [[{ label: 'a', items: [{ start: 0, end: 5 }] }]],
  sankey: [
    [{ source: 'a', target: 'b', value: 1 }],
    { links: [{ source: 'a', target: 'b', value: 1 }] },
    { nodes: [{ id: 'a', label: 'A' }], links: [{ source: 'a', target: 'b', value: 1 }] },
  ],
  heatmap: [[{ x: 'a', y: 'r', value: 1 }], [{ date: new Date(2026, 0, 1), value: 1 }]],
  candlestick: [[{ x: 1, open: 1, high: 3, low: 0, close: 2 }]],
  treemap: [[{ label: 'a', value: 1 }], [{ label: 'g', children: [{ label: 'a', value: 1 }] }]],
  radar: [POINTS, [{ id: 's', name: 'S', data: POINTS }]],
  scatter: [[{ x: 1, y: 2 }], [{ id: 's', name: 'S', data: [{ x: 1, y: 2 }] }]],
};
const TYPES = Object.keys(SHAPES) as ChartType[];

describe('<cyber-chart>', () => {
  it('keeps a point appended right after new data', async () => {
    const el = html(`<cyber-chart type="line" options='{"animate":false}'></cyber-chart>`);
    await settled();
    el.data = POINTS;
    const chart = el.chart as LineChart;
    chart.append({ x: 'Late', y: 1 });
    chart.toSVG();
    await settled();
    expect(count(el, '.cyber-chart__point')).toBe(POINTS.length + 1);
  });

  it('draws from attributes alone, in the light DOM, over what was inside', async () => {
    const el = html(
      `<cyber-chart type="bar" data='${JSON.stringify(POINTS)}' options='{"animate":false,"ariaLabel":"Sales"}'></cyber-chart>`
    );
    el.remove();
    await settled();
    el.append('No chart');
    document.body.append(el);
    expect(count(el, '.cyber-chart__bar')).toBe(2);
    expect(el.querySelector('title')!.textContent).toBe('Sales');
    expect(el.shadowRoot).toBeNull();
    expect(el.textContent).not.toContain('No chart');
    expect(errors).not.toHaveBeenCalled();
  });

  it.each<[ChartType, string]>([
    ['line', '.cyber-chart__point'],
    ['donut', '.cyber-chart__segment'],
    ['sparkline', '.cyber-sparkline__content'],
    ['gauge', '.cyber-chart__value-arc'],
    ['radar', 'svg'],
    ['scatter', 'svg'],
    ['heatmap', 'svg'],
    ['candlestick', 'svg'],
    ['treemap', 'svg'],
  ])('draws a %s chart', (type, selector) => {
    const el = document.createElement('cyber-chart');
    el.type = type;
    el.options = quiet;
    if (type === 'line') {
      el.data = POINTS;
    } else if (type === 'donut') {
      el.data = [{ label: 'a', value: 1 }];
    } else if (type === 'sparkline') {
      el.data = [1, 2];
    } else if (type === 'gauge') {
      el.data = 72;
    }
    document.body.append(el);
    expect(el.querySelector(selector)).not.toBeNull();
    expect(errors).not.toHaveBeenCalled();
    if (type === 'gauge') {
      expect(el.querySelector('svg')!.getAttribute('aria-valuenow')).toBe('72');
    }
  });

  it.each(TYPES)('draws every form of data a %s chart takes', async (type) => {
    for (const data of SHAPES[type]) {
      const empty = html(`<cyber-chart type="${type}" options='{"animate":false}'></cyber-chart>`);
      const before = count(empty, 'svg *');
      empty.data = data;
      await settled();
      const attribute = JSON.stringify(data).replaceAll("'", '&#39;');
      const drawn = count(empty, 'svg *');
      const written = html(
        `<cyber-chart type="${type}" data='${attribute}' options='{"animate":false}'></cyber-chart>`
      );
      if (type !== 'gauge') {
        expect(drawn).toBeGreaterThan(before);
      }
      // JSON has no dates: they need the property
      if (!attribute.includes('"date"')) {
        expect(count(written, 'svg *')).toBe(drawn);
      }
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it.each(TYPES)('says so when the data is no data of a %s chart', (type) => {
    const key = type === 'gauge' ? 'value' : 'data';
    for (const wrong of ['"text"', 'null']) {
      const el = html(
        `<cyber-chart type="${type}" options='{"animate":false,"${key}":${wrong}}'></cyber-chart>`
      );
      expect(count(el, 'svg')).toBe(1);
      expect(errors).toHaveBeenCalledOnce();
      expect(errors.mock.calls[0][0]).toContain('data must be');
      errors.mockClear();
    }
  });

  it('updates the same chart once for properties set together', async () => {
    const el = document.createElement('cyber-chart') as CyberChartElement<'line'>;
    el.data = POINTS;
    el.options = quiet;
    document.body.append(el);
    const { chart } = el;
    expect(chart).toBeInstanceOf(LineChart);
    const setOptions = vi.spyOn(chart!, 'setOptions');
    el.data = [...POINTS, { x: 'Mar', y: 5 }];
    el.options = { ...quiet, theme: 'green' };
    expect(setOptions).not.toHaveBeenCalled();
    await settled();
    expect(setOptions).toHaveBeenCalledOnce();
    expect(el.chart).toBe(chart);
    expect(count(el, '.cyber-chart__point')).toBe(3);
  });

  it('switches the chart when the type changes', async () => {
    const el = html(`<cyber-chart data='${JSON.stringify(POINTS)}'></cyber-chart>`);
    expect(count(el, '.cyber-chart__line')).toBe(1);
    el.setAttribute('type', 'bar');
    await settled();
    expect(count(el, '.cyber-chart__line')).toBe(0);
    expect(count(el, '.cyber-chart__bar')).toBe(2);
    expect(count(el, 'svg')).toBe(1);
  });

  it('takes properties a framework set before the tag was defined', () => {
    const el = document.createElement('late-chart') as unknown as CyberChartElement<'bar'>;
    el.type = 'bar';
    el.data = POINTS;
    el.options = quiet;
    document.body.append(el);
    defineCyberChart('late-chart');
    // happy-dom does not upgrade elements in place; reconnecting a clone of the state does
    const upgraded = document.createElement('late-chart') as unknown as CyberChartElement<'bar'>;
    for (const name of ['type', 'data', 'options'] as const) {
      Object.defineProperty(upgraded, name, {
        value: el[name],
        configurable: true,
        writable: true,
        enumerable: true,
      });
    }
    document.body.append(upgraded);
    expect(count(upgraded, '.cyber-chart__bar')).toBe(2);
    expect(Object.hasOwn(upgraded, 'data')).toBe(false);
  });

  it('reports broken JSON and draws an empty chart', () => {
    const el = html(`<cyber-chart type="line" data='[{"x":1,' options='{oops'></cyber-chart>`);
    expect(count(el, 'svg')).toBe(1);
    expect(count(el, '.cyber-chart__point')).toBe(0);
    const messages = errors.mock.calls.map(([message]) => String(message));
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatch(
      /<cyber-chart type="line">: the "data" attribute is not valid JSON/
    );
    expect(messages[1]).toMatch(/the "options" attribute/);
  });

  it.each([
    [`data='{"a":1}'`, /data must be an array/, 1],
    [`type="gauge" data='"high"'`, /data must be a number/, 1],
    [`type="sankey" data='{}'`, /data must be an array or { nodes, links }/, 1],
    [`type="sankey" data='{"nodes":[{"id":"a"}],"links":5}'`, /or { nodes, links }/, 1],
    [`type="sankey" data='{"links":[]}'`, null, 1],
    [`type="gauge" data="null"`, null, 1],
    [`data="null" options="null"`, null, 1],
    [`data='[1,null,"x",{}]'`, null, 1],
    [`type="pie"`, /unknown chart type\. Use one of: line, bar/, 0],
    [`type="constructor"`, /unknown chart type/, 0],
    [`data='[{"x":1,"y":2}]' options='{"annotations":5}'`, /could not draw/, 1],
  ])('never throws: %s', (attributes, message, charts) => {
    const el = html(`<cyber-chart ${attributes}></cyber-chart>`);
    expect(count(el, 'svg')).toBe(charts);
    expect(errors).toHaveBeenCalledTimes(message ? 1 : 0);
    if (message) {
      expect(errors.mock.calls[0][0]).toMatch(message);
    }
  });

  it('dispatches chart events as bubbling DOM events', () => {
    const el = html(`<cyber-chart data='${JSON.stringify(POINTS)}'></cyber-chart>`);
    const clicks: unknown[] = [];
    el.addEventListener('cyber-point-click', (event) => clicks.push(event.detail.data));
    const above = vi.fn();
    document.body.addEventListener('cyber-point-click', above);
    el.querySelectorAll('.cyber-chart__point')[1].dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    expect(clicks).toEqual([expect.objectContaining({ point: POINTS[1] })]);
    expect(above).toHaveBeenCalledOnce();
    document.body.removeEventListener('cyber-point-click', above);
  });

  it('survives a move and cleans up when removed', async () => {
    const el = html(`<cyber-chart data='${JSON.stringify(POINTS)}'></cyber-chart><main></main>`);
    const { chart } = el;
    document.querySelector('main')!.append(el);
    await settled();
    expect(el.chart).toBe(chart);
    el.remove();
    await settled();
    expect(el.chart).toBeNull();
    expect(el.childNodes).toHaveLength(0);
    document.body.append(el);
    expect(count(el, '.cyber-chart__point')).toBe(2);
  });

  it('can be defined twice', () => {
    expect(() => defineCyberChart()).not.toThrow();
  });
});
