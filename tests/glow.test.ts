// @vitest-environment happy-dom
/**
 * The glow: a halo behind marks that keep their exact shape, the same one on
 * every chart.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { createChart } from '../src/index';
import { createGlowFilter } from '../src/utils/svg';

import { mount, resetDocument } from './helpers/dom';

import type { ChartOptionsMap, ChartType } from '../src/index';
import type { GlowConfig } from '../src/types';

beforeEach(resetDocument);

const points = [
  { x: 'Jan', y: 12 },
  { x: 'Feb', y: 30 },
];
const segments = [
  { label: 'A', value: 3 },
  { label: 'B', value: 5 },
];
/** The chart, its marks that glow, and how many filters they may share */
const CHARTS: Array<[ChartType, object, string, number]> = [
  ['line', { data: points }, '.cyber-chart__line', 1],
  ['bar', { data: points, showValues: true }, '.cyber-chart__bar', 1],
  ['donut', { data: segments }, '.cyber-chart__segment', 1],
  ['gauge', { value: 4 }, '.cyber-chart__value-arc, .cyber-chart__indicator', 1],
  ['sparkline', { data: [1, 5, 2] }, '.cyber-sparkline__line, .cyber-sparkline__point', 1],
  ['radar', { data: [...points, { x: 'Mar', y: 9 }] }, '.cyber-chart__line', 1],
  ['scatter', { data: [{ x: 1, y: 2 }, { x: 3, y: 5 }] }, '.cyber-chart__marker', 1], // prettier-ignore
  ['heatmap', { data: [{ x: 'a', y: 'r', value: 1 }, { x: 'b', y: 'r', value: 9 }] }, '.cyber-chart__cells--hot .cyber-chart__cell', 1], // prettier-ignore
  ['candlestick', { data: [1, 2].map((x) => ({ x, open: x, high: x + 2, low: x - 1, close: x + 1 })) }, '.cyber-chart__candle', 1], // prettier-ignore
];

function draw(type: ChartType, options: object): HTMLElement {
  const el = mount();
  createChart(type, el, { animate: false, ...options } as unknown as ChartOptionsMap[ChartType]);
  return el;
}

const steps = (filter: Element) => [...filter.children];
const strength = (config: GlowConfig) => {
  const mix = createGlowFilter('id', 'cyan', config).querySelector('[operator="arithmetic"]')!;
  return Number(mix.getAttribute('k2')) + Number(mix.getAttribute('k3'));
};
const reach = (config: GlowConfig) =>
  [...createGlowFilter('id', 'cyan', config).querySelectorAll('feGaussianBlur')].map((step) =>
    Number(step.getAttribute('stdDeviation'))
  );

describe('createGlowFilter', () => {
  it('draws the mark itself last and as it is, over a halo cut out behind it', () => {
    const filter = createGlowFilter('id', 'cyan');
    const last = steps(filter).at(-1)!;
    // "over" is the default operator
    expect(last.tagName).toBe('feComposite');
    expect(last.getAttribute('operator')).toBeNull();
    expect(last.getAttribute('in')).toBe('SourceGraphic');
    const cut = filter.querySelector('[operator="out"]')!;
    expect(cut.getAttribute('in2')).toBe('SourceGraphic');
    expect(last.getAttribute('in2')).toBe(cut.getAttribute('result'));
  });

  it('keeps the colours of the page', () => {
    // The default of filters, linearRGB, rounds every colour twice
    const filter = createGlowFilter('id', 'cyan');
    expect(filter.getAttribute('color-interpolation-filters')).toBe('sRGB');
  });

  it('reaches as far as blur says, as bright as intensity says', () => {
    const [near, far] = reach({});
    expect(far).toBeGreaterThan(near);
    expect(reach({ blur: 8 })).toEqual([near * 2, far * 2]);
    expect(reach({ intensity: 0.5 })).toEqual([near, far]);
    expect(strength({ intensity: 0.5 })).toBeCloseTo(strength({}) / 2);
  });

  it('glows in the colour of the mark, or of the theme on request', () => {
    expect(createGlowFilter('id', 'green').querySelector('feFlood')).toBeNull();
    const flood = createGlowFilter('id', 'green', { useThemeColor: true }).querySelector('feFlood');
    expect(flood?.getAttribute('style')).toContain('--cyber-green-500');
  });
});

describe('glow on charts', () => {
  it.each(CHARTS)('%s lights its marks with one shared filter', (type, options, marks, count) => {
    const el = draw(type, options);
    const lit = [...el.querySelectorAll('[filter]')];
    expect(lit).toHaveLength(count);
    const found = [...el.querySelectorAll(marks)];
    expect(found.length).toBeGreaterThan(0);
    for (const mark of found) {
      expect(lit.some((element) => element.contains(mark))).toBe(true);
    }
    expect(el.querySelectorAll('filter')).toHaveLength(1);
    const id = /url\(#(.+)\)/.exec(lit[0].getAttribute('filter')!)![1];
    const filter = el.querySelector(`[id="${id}"]`)!;
    // One sized by the bounding box would hide a straight line, whose box has no area
    expect(filter.getAttribute('filterUnits')).toBe('userSpaceOnUse');
    expect(draw(type, { ...options, glow: false }).querySelector('[filter], filter')).toBeNull();
  });

  it.each(CHARTS)('%s keeps its texts out of the glow', (type, options) => {
    const el = draw(type, options);
    expect(el.querySelectorAll('[filter] text')).toHaveLength(0);
  });

  it('keeps bars exactly as long as their value', () => {
    const el = draw('bar', { data: points, yAxis: { min: 0, max: 30 } });
    const bars = [...el.querySelectorAll('.cyber-chart__bar')];
    expect(bars.map((bar) => Number(bar.getAttribute('height')))).toEqual([96, 240]);
    expect(bars.map((bar) => bar.getAttribute('filter'))).toEqual([null, null]);
  });
});
