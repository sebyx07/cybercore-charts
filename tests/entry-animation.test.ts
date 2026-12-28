// @vitest-environment happy-dom
/**
 * Entry animations: the start state has to reach the browser before the end
 * state is set, and a responsive chart keeps them when it learns its size.
 */

import { resolve } from 'node:path';

import { compile } from 'sass';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BarChart } from '../src/charts/BarChart';
import { CandlestickChart } from '../src/charts/CandlestickChart';
import { DonutChart } from '../src/charts/DonutChart';
import { GaugeChart } from '../src/charts/GaugeChart';
import { HeatmapChart } from '../src/charts/HeatmapChart';
import { LineChart } from '../src/charts/LineChart';
import { RadarChart } from '../src/charts/RadarChart';
import { SankeyChart } from '../src/charts/SankeyChart';
import { ScatterChart } from '../src/charts/ScatterChart';
import { Sparkline } from '../src/charts/Sparkline';
import { TimelineChart } from '../src/charts/TimelineChart';
import { TreemapChart } from '../src/charts/TreemapChart';

import { mount, resetDocument } from './helpers/dom';

import type { BaseChart } from '../src/charts/BaseChart';
import type { DataPoint } from '../src/types';

const data: DataPoint[] = [
  { x: 'Jan', y: 4 },
  { x: 'Feb', y: 9 },
];

let frames: FrameRequestCallback[] = [];

function frame(): void {
  frames.splice(0).forEach((callback) => callback(performance.now()));
}

beforeEach(() => {
  resetDocument();
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const circles = (el: Element) => [...el.querySelectorAll<SVGElement>('.cyber-chart__point')];

/** Counts style passes, and what the first point looked like in each */
function watchStyle(el: Element): string[] {
  const seen: string[] = [];
  const original = globalThis.getComputedStyle.bind(globalThis);
  vi.stubGlobal('getComputedStyle', (element: Element) => {
    seen.push(circles(el)[0]?.style.opacity ?? '');
    return original(element);
  });
  return seen;
}

describe('entry animation', () => {
  it('lets the browser compute the start state once, right before the end state', () => {
    const el = mount();
    const seen = watchStyle(el);
    const chart = new LineChart(el, { data });
    expect(seen).toEqual([]);
    frame();
    expect(seen).toEqual(['0']);
    expect(circles(el).map((c) => c.style.opacity)).toEqual(['1', '1']);
    chart.update([...data, { x: 'Mar', y: 2 }]);
    frame();
    expect(seen).toEqual(['0', '0']);
  });

  it('costs no style pass while streaming or without motion', () => {
    const el = mount();
    const chart = new LineChart(el, { data });
    const spark = new Sparkline(mount(), { data: [1, 2] });
    frame();
    const seen = watchStyle(el);
    for (let i = 0; i < 5; i++) {
      chart.append({ x: `d${i}`, y: i });
      spark.append(i);
      frame();
    }
    document.documentElement.setAttribute('data-motion', 'reduce');
    new LineChart(mount(), { data });
    new BarChart(mount(), { data, animate: false });
    frame();
    expect(seen).toEqual([]);
  });

  it('needs no style pass during render, in any chart', () => {
    const seen = watchStyle(document.body);
    new RadarChart(mount(), { data });
    new ScatterChart(mount(), { data: [{ x: 1, y: 2 }] });
    new BarChart(mount(), { data });
    expect(seen).toEqual([]);
  });
});

describe('the origin of a mark that grows', () => {
  const css = compile(resolve(import.meta.dirname, '../src/styles/cyber-charts.scss')).css;
  const styled = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selectors]) => selectors.includes(selector))
      .map(([, , declarations]) => declarations)
      .join();

  it('is the centre of a point, also with the box the stylesheet sets', () => {
    const el = mount();
    new LineChart(el, { data });
    for (const { style } of circles(el)) {
      expect([style.transformBox, style.transformOrigin]).toEqual(['fill-box', 'center']);
    }
  });

  it('is the centre of the ring for a donut segment: the stylesheet sets no other box', () => {
    const el = mount();
    new DonutChart(el, { data: [{ label: 'a', value: 1 }], legend: { show: false } });
    const { style } = el.querySelector<SVGElement>('.cyber-chart__segment')!;
    expect(style.transformOrigin).toBe('150px 150px');
    expect(styled('.cyber-chart__segment')).toContain('cursor');
    expect(styled('.cyber-chart__segment')).not.toContain('transform-box');
  });
});

describe('a responsive chart', () => {
  let resize: (width: number, height: number) => void;

  beforeEach(() => {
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
    // The size throttle compares timestamps
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
  });

  const playing = (el: Element) => circles(el).some((c) => c.style.transition !== '');

  it('plays the entry animation at its first real size, and only there', () => {
    const el = mount();
    const chart = new LineChart(el, { data, responsive: true });
    frame();
    // The options may change before the first size arrives
    chart.setOptions({ theme: 'green' });
    resize(640, 300);
    expect(el.querySelector('svg')!.getAttribute('width')).toBe('640');
    expect(playing(el)).toBe(true);
    expect(circles(el)[0].style.opacity).toBe('0');
    frame();
    expect(circles(el)[0].style.opacity).toBe('1');
    resize(500, 300);
    expect(playing(el)).toBe(false);
  });

  const parts = [
    { label: 'a', value: 3 },
    { label: 'b', value: 2 },
  ];
  const cells = [
    { x: 'a', y: 'r', value: 1 },
    { x: 'b', y: 'r', value: 2 },
  ];
  const sessions = [
    { x: 'a', open: 1, close: 2, high: 3, low: 0 },
    { x: 'b', open: 2, close: 1, high: 3, low: 0 },
  ];
  const links = [{ source: 'a', target: 'b', value: 4 }];
  const lanes = [{ label: 'a', items: [{ start: 0, end: 5 }] }];
  const three = [...data, { x: 'Mar', y: 5 }];

  it.each<[string, (el: HTMLElement) => BaseChart]>([
    ['bar', (el) => new BarChart(el, { data, responsive: true })],
    ['donut', (el) => new DonutChart(el, { data: parts, responsive: true })],
    ['radar', (el) => new RadarChart(el, { data: three, responsive: true })],
    ['scatter', (el) => new ScatterChart(el, { data: [{ x: 1, y: 2 }], responsive: true })],
    ['heatmap', (el) => new HeatmapChart(el, { data: cells, responsive: true })],
    ['candlestick', (el) => new CandlestickChart(el, { data: sessions, responsive: true })],
    ['treemap', (el) => new TreemapChart(el, { data: parts, responsive: true })],
    ['sankey', (el) => new SankeyChart(el, { data: links, responsive: true })],
    ['timeline', (el) => new TimelineChart(el, { data: lanes, responsive: true })],
  ])('plays it at the first real size of a %s chart too', (_name, create) => {
    const el = mount();
    const moving = () => el.querySelectorAll('svg [style*="transition"]').length;
    create(el);
    expect(moving()).toBeGreaterThan(0);
    frame();
    resize(640, 360);
    expect(moving()).toBeGreaterThan(0);
    frame();
    resize(500, 360);
    expect(moving()).toBe(0);
  });

  it('does not save the animation up when the first size changes nothing', () => {
    const el = mount();
    new LineChart(el, { data, responsive: true, width: 400, height: 300 });
    resize(400, 300);
    resize(500, 300);
    expect(playing(el)).toBe(false);
  });

  it('does not replay it when responsiveness is switched on later', () => {
    const el = mount();
    const chart = new LineChart(el, { data });
    frame();
    chart.setOptions({ responsive: true });
    resize(640, 300);
    expect(playing(el)).toBe(false);
  });
});

describe('export during the entry animation', () => {
  it('shows a gauge at its value', () => {
    const el = mount();
    const chart = new GaugeChart(el, { value: 72 });
    const text = new DOMParser()
      .parseFromString(chart.toSVG(), 'image/svg+xml')
      .querySelector('.cyber-chart__value-text')!;
    expect(text.textContent).toBe('72');
    expect(chart.getValue()).toBe(72);
  });
});
