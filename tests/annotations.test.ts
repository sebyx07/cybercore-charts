// @vitest-environment happy-dom
/**
 * Annotations of line and bar charts, and per-point colours.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BarChart } from '../src/charts/BarChart';
import { LineChart } from '../src/charts/LineChart';

import { markup, mount, numbers, resetDocument, texts } from './helpers/dom';

import type { ChartAnnotation, DataPoint, DataSeries } from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const PLOT = { width: 330, height: 240 };
const data: DataPoint[] = [
  { x: 'Jan', y: 40 },
  { x: 'Feb', y: 62 },
  { x: 'Mar', y: 55 },
  { x: 'Apr', y: 81 },
];
const two: DataSeries[] = [
  { id: 'up', name: 'Uplink', data },
  { id: 'down', name: 'Downlink', data: data.map((p) => ({ ...p, y: p.y / 2 })) },
];

beforeEach(() => {
  resetDocument();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Boxes of text elements, by the library's own width estimate */
function boxes(el: Element, selector: string, dy = 0) {
  return [...el.querySelectorAll(selector)].map((text) => {
    const width = [...(text.lastChild?.textContent ?? '')].length * 11 * 0.6;
    const x = Number(text.getAttribute('x'));
    const left = text.getAttribute('text-anchor') === 'start' ? x : x - width / 2;
    const y = Number(text.getAttribute('y')) + dy;
    return { left, right: left + width, top: y - 6, bottom: y + 6 };
  });
}

type Box = ReturnType<typeof boxes>[number];
const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const LABEL = '.cyber-chart__annotation-label';

describe('annotations', () => {
  it('adds nothing to a chart without them', () => {
    const plain = mount();
    const empty = mount();
    new LineChart(plain, { ...quiet, data });
    new LineChart(empty, { ...quiet, data, annotations: [] });
    const normalize = (el: Element) => markup(el).replace(/cyber-chart-\d+-/g, '');
    expect(normalize(empty)).toBe(normalize(plain));
  });

  it('grows the value axis to show a threshold above the data', () => {
    for (const Chart of [LineChart, BarChart]) {
      const el = mount();
      new Chart(el, { ...quiet, data, annotations: [{ type: 'line', y: 180, label: 'Limit' }] });
      const d = el.querySelector('.cyber-chart__annotation--line')!.getAttribute('d')!;
      const [, , y1, , x2, y2] = d.split(' ').map(Number);
      expect(y1).toBe(y2);
      expect(y1).toBeGreaterThan(0);
      expect(y1).toBeLessThan(PLOT.height / 2);
      expect(x2).toBe(PLOT.width);
    }
  });

  it('does not draw a threshold a fixed axis excludes, or an unknown category', () => {
    const el = mount();
    new LineChart(el, {
      ...quiet,
      data,
      yAxis: { min: 0, max: 100 },
      annotations: [
        { type: 'line', y: 180, label: 'Above' },
        { type: 'line', x: 'December', label: 'Nowhere' },
      ],
    });
    expect(el.querySelectorAll('.cyber-chart__annotation')).toHaveLength(0);
    expect(texts(el, LABEL)).toEqual([]);
  });

  it('puts bands behind the data and lines above it', () => {
    const el = mount();
    new BarChart(el, {
      ...quiet,
      data,
      annotations: [
        { type: 'band', x: ['Feb', 'Mar'] },
        { type: 'line', y: 50 },
      ],
    });
    const order = [...el.querySelector('.cyber-chart__area')!.children];
    const bars = order.findIndex((g) => g.matches('.cyber-chart__bars'));
    const at = (type: string) => order.findIndex((g) => g.querySelector(`[class*="--${type}"]`));
    expect(at('band')).toBeLessThan(bars);
    expect(at('line')).toBeGreaterThan(bars);
    // Two of four categories
    expect(numbers(el, '.cyber-chart__annotation--band', 'width')[0]).toBeCloseTo(PLOT.width / 2);
  });

  it('draws a value threshold upright on horizontal bars', () => {
    const el = mount();
    new BarChart(el, {
      ...quiet,
      data,
      orientation: 'horizontal',
      annotations: [{ type: 'line', y: 50 }],
    });
    const d = el.querySelector('.cyber-chart__annotation--line')!.getAttribute('d')!;
    const [, x1, y1, , x2, y2] = d.split(' ').map(Number);
    expect(x1).toBe(x2);
    expect([y1, y2]).toEqual([0, PLOT.height]);
  });

  it('keeps labels inside the plot and apart from each other', () => {
    const el = mount();
    const annotations: ChartAnnotation[] = [
      { type: 'line', x: 'Apr', label: 'Release at the right edge' },
      { type: 'line', x: 'Apr', label: 'Second release' },
      { type: 'line', x: 'Jan', label: 'Start' },
      { type: 'point', x: 'Jan', y: 81, label: 'A long label on the left edge' },
      { type: 'line', y: 100, label: 'Top' },
      { type: 'band', y: [0, 1], label: 'Bottom' },
      { type: 'line', y: 60, label: 'x'.repeat(200) },
    ];
    new LineChart(el, { ...quiet, data, annotations });
    const labels = boxes(el, LABEL);
    expect(labels).toHaveLength(annotations.length);
    for (const box of labels) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(PLOT.width);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(PLOT.height);
    }
    labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
  });

  it('moves a label out from under the legend', () => {
    for (const Chart of [LineChart, BarChart]) {
      const el = mount();
      const padding = { top: 8, right: 20, bottom: 40, left: 50 };
      new Chart(el, {
        ...quiet,
        data: two,
        padding,
        annotations: [{ type: 'line', x: 'Apr', label: 'Solar flare' }],
      });
      const legend = boxes(el, '.cyber-chart__legend-text', -padding.top).map((box) => ({
        ...box,
        left: box.left - padding.left,
        right: box.right - padding.left,
      }));
      expect(legend).toHaveLength(2);
      const [label] = boxes(el, LABEL);
      expect(legend.some((box) => overlap(box, label))).toBe(false);
    }
  });

  it('draws a mark at the top of the plot below the legend', () => {
    for (const Chart of [LineChart, BarChart]) {
      const el = mount();
      new Chart(el, {
        ...quiet,
        data: two,
        yAxis: { min: 0, max: 81 },
        annotations: [{ type: 'point', x: 'Apr', y: 81 }],
      });
      const mark = el.querySelector('.cyber-chart__annotation--point')!;
      const [, plotTop] = /, ?([\d.]+)\)/.exec(
        mark.closest('[transform]')!.getAttribute('transform')!
      )!;
      const [, , top] = mark.getAttribute('d')!.split(' ');
      const [name] = numbers(el, '.cyber-chart__legend-text', 'y');
      // Half the height of its letters
      expect(Number(plotTop) + Number(top)).toBeGreaterThanOrEqual(name + 5);
    }
  });

  it('names them in the description, also next to a custom one', () => {
    const el = mount();
    const annotations: ChartAnnotation[] = [
      { type: 'line', y: 1200, label: 'Target' },
      { type: 'band', y: [20, 40] },
      { type: 'point', x: 'Mar', y: 55, label: 'Launch' },
    ];
    const chart = new LineChart(el, { ...quiet, data, annotations });
    const text = 'Annotations: Target, line at 1,200; band at 20 to 40; Launch, point at Mar, 55.';
    expect(el.querySelector('desc')!.textContent).toContain(text);
    chart.setOptions({ description: 'Mine.' });
    expect(el.querySelector('desc')!.textContent).toBe(`Mine. ${text}`);
  });

  it('rejects a colour that could load something, and sets labels as text', () => {
    const el = mount();
    new LineChart(el, {
      ...quiet,
      data,
      annotations: [{ type: 'line', y: 5, color: 'url(https://x.test/a)', label: '<img src=x>' }],
    });
    expect(markup(el)).not.toContain('x.test');
    expect(el.querySelector('img')).toBeNull();
    expect(texts(el, LABEL)).toEqual(['<img src=x>']);
  });

  it('never writes NaN for broken input', () => {
    const annotations = [
      { type: 'line', y: NaN, label: 'a' },
      { type: 'line', y: null, label: 'b' },
      { type: 'line', label: 'c' },
      { type: 'band', y: [10, Infinity], label: 'd' },
      { type: 'point', x: null, y: 3, label: 'e' },
    ] as unknown as ChartAnnotation[];
    for (const Chart of [LineChart, BarChart]) {
      for (const points of [[], data]) {
        const el = mount();
        new Chart(el, { ...quiet, data: points, annotations, description: '-' });
        expect(el.querySelector('.cyber-chart__area')!.outerHTML).not.toMatch(/NaN|Infinity/);
      }
    }
  });
});

describe('point colours', () => {
  const paint = (el: Element) => el.getAttribute('fill') || (el as SVGElement).style.fill;
  const colored = data.map((p, i) => (i === 1 ? { ...p, color: '#ff2200' } : p));

  it('colours one line point, its tooltip swatch, and not the line', () => {
    const el = mount();
    new LineChart(el, { ...quiet, data: colored });
    const points = [...el.querySelectorAll<SVGElement>('.cyber-chart__point')];
    expect(paint(points[1])).toBe('#ff2200');
    expect(paint(points[0])).toContain('--color-accent');
    const line = el.querySelector<SVGElement>('.cyber-chart__line')!;
    expect(line.style.stroke).toContain('--color-accent');
    points[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(document.querySelector('[role="tooltip"]')!.outerHTML).toContain('#ff2200');
  });

  it('colours one bar', () => {
    const el = mount();
    new BarChart(el, { ...quiet, data: colored });
    const bars = [...el.querySelectorAll('.cyber-chart__bar')];
    const stopOf = (bar: Element) => {
      const id = /url\(#(.+)\)/.exec(bar.getAttribute('fill')!)![1];
      const stop = el.querySelector<SVGElement>(`[id="${id}"] stop`)!;
      return stop.getAttribute('stop-color') || stop.style.getPropertyValue('stop-color');
    };
    expect(stopOf(bars[1])).toBe('#ff2200');
    expect(stopOf(bars[0])).toContain('--color-accent');
  });

  it('keeps the series colour when the point colour is unsafe', () => {
    for (const Chart of [LineChart, BarChart]) {
      const el = mount();
      const color = 'red;background:url(https://x.test/a)';
      new Chart(el, { ...quiet, data: data.map((p) => ({ ...p, color })), showValues: true });
      expect(markup(el)).not.toContain('x.test');
      expect(markup(el)).toContain('--color-accent');
    }
  });
});
