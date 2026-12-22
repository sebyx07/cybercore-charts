// @vitest-environment happy-dom
/**
 * Linked charts: `syncGroup`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BarChart } from '../src/charts/BarChart';
import { LineChart } from '../src/charts/LineChart';

import { mount, press, resetDocument } from './helpers/dom';

import type { DataPoint } from '../src/types';

const quiet = { animate: false, locale: 'en-US', syncGroup: 'ops' } as const;
const make = (scale: number): DataPoint[] =>
  ['Jan', 'Feb', 'Mar'].map((x, i) => ({ x, y: (i + 1) * scale }));

beforeEach(() => {
  resetDocument();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  // Leaves the module's groups empty for the next test
  charts.splice(0).forEach((chart) => chart.destroy());
  vi.restoreAllMocks();
});

const charts: Array<LineChart | BarChart> = [];

function line(options: Partial<ConstructorParameters<typeof LineChart>[1]> = {}) {
  const el = mount();
  const chart = new LineChart(el, { ...quiet, data: make(10), ...options });
  charts.push(chart);
  return { el, chart };
}

function bar(options: Partial<ConstructorParameters<typeof BarChart>[1]> = {}) {
  const el = mount();
  const chart = new BarChart(el, { ...quiet, data: make(100), ...options });
  charts.push(chart);
  return { el, chart };
}

const over = (el: Element) => el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
const out = (el: Element) => el.closest('svg')!.dispatchEvent(new MouseEvent('mouseleave'));
const cursors = (el: Element) => el.querySelectorAll('.cyber-chart__cursor').length;
const tips = () =>
  [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')]
    .filter((tip) => tip.style.opacity === '1')
    .map((tip) => tip.textContent);

/** Moves the pointer over a chart drawn at 400x300 but shown at half that size */
function moveTo(el: Element, x: number, y = 50): void {
  const svg = el.querySelector('svg')!;
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
    ...{ left: 100, top: 0, width: 200, height: 150, right: 300, bottom: 150, x: 100, y: 0 },
    toJSON: () => ({}),
  });
  svg.dispatchEvent(new MouseEvent('mousemove', { clientX: 100 + x, clientY: y, bubbles: true }));
}

describe('syncGroup', () => {
  it('keeps the cursor of a focused mark when the pointer leaves the chart', () => {
    const [one, two] = [bar({ syncGroup: 'g' }), bar({ syncGroup: 'g' })];
    const mark = one.el.querySelector<SVGElement>('[data-item="1"]')!;
    mark.focus();
    over(mark);
    out(mark);
    expect(cursors(two.el)).toBeGreaterThan(0);
    mark.blur();
    expect(cursors(two.el)).toBe(0);
  });

  it('shows the hovered x with its values on the other charts, and clears it', () => {
    const a = line();
    const b = bar();
    const other = line({ syncGroup: 'elsewhere' });
    const alone = line({ syncGroup: undefined });
    const point = a.el.querySelectorAll('.cyber-chart__point')[1];
    over(point);
    expect(cursors(b.el)).toBeGreaterThan(0);
    expect(tips()).toEqual(expect.arrayContaining(['Series 1Feb: 20', 'Series 1Feb: 200']));
    expect(cursors(other.el) + cursors(alone.el)).toBe(0);
    out(point);
    expect(cursors(a.el) + cursors(b.el)).toBe(0);
    expect(tips()).toEqual([]);
  });

  it('follows keyboard focus, and Escape dismisses it everywhere', () => {
    const a = bar();
    const b = line();
    const [first] = a.el.querySelectorAll<SVGElement>('.cyber-chart__bar');
    first.focus();
    press(first, 'ArrowRight');
    expect(tips()).toEqual(expect.arrayContaining(['Series 1Feb: 20', 'Series 1Feb: 200']));
    press(document.activeElement!, 'Escape');
    expect(tips()).toEqual([]);
    expect(cursors(b.el)).toBe(0);
  });

  it('does not fire the hover event of the charts that follow', () => {
    const a = line();
    const b = bar();
    const hover = vi.fn();
    b.chart.on('barHover', hover);
    over(a.el.querySelectorAll('.cyber-chart__point')[0]);
    expect(hover).not.toHaveBeenCalled();
  });

  it('picks the nearest x between marks, also without points and at another size', () => {
    const a = line({ showPoints: false });
    const b = line();
    // 330px of plot from x = 50: Feb is centred on 215, shown at 107
    moveTo(a.el, 110);
    expect(tips()).toEqual(['Series 1Feb: 20', 'Series 1Feb: 20']);
    moveTo(a.el, 180);
    expect(tips()).toEqual(['Series 1Mar: 30', 'Series 1Mar: 30']);
    a.el.querySelector('svg')!.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tips()).toEqual([]);
    expect(cursors(b.el)).toBe(0);
  });

  it('reads the category axis of horizontal bars downwards', () => {
    const a = bar({ orientation: 'horizontal' });
    line();
    moveTo(a.el, 20, 120);
    expect(tips()).toContain('Series 1Mar: 30');
  });

  it('shows nothing where the chart has no such x', () => {
    const a = line();
    const b = bar({ data: [{ x: 'Dec', y: 1 }] });
    over(a.el.querySelectorAll('.cyber-chart__point')[0]);
    expect(cursors(b.el)).toBeGreaterThanOrEqual(0);
    expect(b.el.querySelectorAll('[class*="cursor--"]')).toHaveLength(0);
    expect(tips()).toHaveLength(1);
  });

  it('keeps the cursor through a data update and leaves the group on change or destroy', () => {
    const a = line();
    const b = bar();
    const point = a.el.querySelectorAll('.cyber-chart__point')[0];
    over(point);
    b.chart.update(make(7));
    expect(cursors(b.el)).toBeGreaterThan(0);
    expect(tips()).toContain('Series 1Jan: 7');
    b.chart.setOptions({ syncGroup: 'other' });
    expect(cursors(b.el)).toBe(0);
    out(point);
    b.chart.setOptions({ syncGroup: 'ops' });
    b.chart.destroy();
    expect(() => over(point)).not.toThrow();
    expect(b.el.childNodes).toHaveLength(0);
  });

  it('clears the others when the hovered chart goes away', () => {
    const a = line();
    const b = bar();
    over(a.el.querySelectorAll('.cyber-chart__point')[0]);
    a.chart.destroy();
    expect(cursors(b.el)).toBe(0);
    expect(tips()).toEqual([]);
  });
});
