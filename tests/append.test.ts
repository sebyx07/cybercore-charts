// @vitest-environment happy-dom
/**
 * Streaming: append() on the line chart and the sparkline.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LineChart } from '../src/charts/LineChart';
import { Sparkline } from '../src/charts/Sparkline';

import { markup, mount, resetDocument, texts } from './helpers/dom';

import type { DataPoint, DataSeries } from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const points = (from: number, count: number): DataPoint[] =>
  Array.from({ length: count }, (_, i) => ({ x: from + i, y: (from + i) % 7 }));

let frames: Array<FrameRequestCallback | null> = [];

/** Runs the frames requested so far */
function frame(): void {
  const due = frames;
  frames = [];
  due.forEach((callback) => callback?.(performance.now()));
}

const pending = () => frames.filter(Boolean).length;

beforeEach(() => {
  resetDocument();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames[id - 1] = null;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const circles = (el: Element) => [...el.querySelectorAll<SVGElement>('.cyber-chart__point')];
const rows = (el: Element) => texts(el, 'tbody th');

describe('LineChart.append', () => {
  it('draws many calls in one frame and keeps the latest window', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 5) });
    const line = el.querySelector('.cyber-chart__line');
    for (let i = 5; i < 30; i++) {
      chart.append({ x: i, y: 1 }, { window: 5 });
    }
    chart.append(points(30, 3), { window: 5 });
    expect(pending()).toBe(1);
    frame();
    expect(circles(el)).toHaveLength(5);
    expect(texts(el, '.cyber-chart__x-axis text')).toEqual(['28', '29', '30', '31', '32']);
    // Moved, not built again
    expect(el.querySelector('.cyber-chart__line')).toBe(line);
  });

  it('draws what a new chart with the same data draws', () => {
    const live = mount();
    const chart = new LineChart(live, { ...quiet, data: points(0, 3), showArea: true });
    chart.append(points(3, 9), { window: 8 });
    frame();
    vi.advanceTimersByTime(10_000);
    const fresh = mount();
    new LineChart(fresh, { ...quiet, data: points(4, 8), showArea: true });
    const normalize = (el: Element) =>
      markup(el)
        .replace(/cyber-chart-\d+-/g, '')
        .replace(/ data-item="\d+"/g, '');
    expect(normalize(live)).toBe(normalize(fresh));
  });

  it('never changes the arrays it was given', () => {
    const data = points(0, 3);
    const series: DataSeries[] = [{ id: 'a', name: 'A', data }];
    const chart = new LineChart(mount(), { ...quiet, data: series });
    chart.append(points(3, 2));
    expect(data).toHaveLength(3);
    expect(series[0].data).toBe(data);
  });

  it('extends the series it is told to, and starts one it does not know', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: [] });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    chart.append(points(0, 2), { series: 'cpu' });
    chart.append(points(0, 2), { series: 'mem' });
    chart.append(points(2, 1), { series: 'cpu' });
    frame();
    const groups = [...el.querySelectorAll('[data-series-id]')];
    expect(groups.map((g) => g.getAttribute('data-series-id'))).toEqual(['cpu', 'mem']);
    expect(groups.map((g) => circles(g).length)).toEqual([3, 2]);
    expect(texts(el, '.cyber-chart__legend-text')).toEqual(['cpu', 'mem']);
  });

  it('does not replay the entry animation, and finishes a running one', () => {
    const el = mount();
    const chart = new LineChart(el, { data: points(0, 4) });
    frame();
    expect(circles(el)[0].style.transition).not.toBe('');
    chart.append(points(4, 1));
    frame();
    const animated = [el.querySelector<SVGElement>('.cyber-chart__line')!, ...circles(el)];
    for (const element of animated) {
      expect(element.style.transition).toBe('');
      expect(element.style.opacity).toBe('');
      expect(element.style.strokeDasharray).toBe('');
    }
    // The series colour stays
    expect(animated[0].style.stroke).toContain('--color-accent');
    expect(pending()).toBe(0);
  });

  it('keeps keyboard focus on its mark, with the label of the point it shows now', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 4) });
    const [first, second] = circles(el);
    first.focus();
    chart.append(points(4, 2), { window: 4 });
    frame();
    expect(document.activeElement).toBe(first);
    expect(document.querySelector('[role="tooltip"]')!.textContent).toContain('2: 2');
    second.focus();
    expect(second.getAttribute('aria-label')).toBe('3: 3');
  });

  it('moves focus to the last mark when the focused one goes', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 5) });
    const marks = circles(el);
    marks[0].focus();
    marks[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement).toBe(marks[4]);
    chart.append(points(5, 1), { window: 2 });
    frame();
    expect(circles(el)).toHaveLength(2);
    expect(document.activeElement).toBe(circles(el)[1]);
    expect(circles(el).map((c) => c.getAttribute('tabindex'))).toEqual(['-1', '0']);
  });

  it('stays in the tab order when the series with the tab stop goes silent', () => {
    const el = mount();
    const data = ['a', 'b'].map((id) => ({ id, name: id, data: points(0, 2) }));
    const chart = new LineChart(el, { ...quiet, data });
    const stops = () => circles(el).filter((mark) => mark.getAttribute('tabindex') === '0');
    stops()[0].focus();
    const silence = [2, 3].map((x) => ({ x, y: NaN }));
    chart.append(silence, { series: 'a', window: 2 });
    frame();
    expect(circles(el)).toHaveLength(2);
    expect(stops()).toHaveLength(1);
    expect(document.activeElement).toBe(stops()[0]);
    // And when nothing was left for a while
    chart.append(silence, { series: 'b', window: 2 });
    frame();
    expect(circles(el)).toHaveLength(0);
    chart.append(points(4, 2), { series: 'b' });
    frame();
    expect(stops()).toHaveLength(1);
  });

  it('has one tab stop when a frame empties one series and fills another', () => {
    const el = mount();
    const series = (id: string, data: DataPoint[]) => ({ id, name: id, data });
    const data = [series('a', points(0, 1)), series('b', []), series('c', [])];
    const chart = new LineChart(el, { ...quiet, data });
    const stops = () => circles(el).filter((mark) => mark.getAttribute('tabindex') === '0');
    stops()[0].focus();
    chart.append({ x: 1, y: NaN }, { series: 'a', window: 1 });
    chart.append(points(1, 2), { series: 'b' });
    frame();
    expect(circles(el)).toHaveLength(2);
    expect(stops()).toHaveLength(1);
    expect(document.activeElement).toBe(stops()[0]);
    expect(document.querySelector('[role="tooltip"]')!.textContent).toContain('b');
    // Without the focus, it is passed on just the same, and nothing takes the focus
    stops()[0].blur();
    chart.append({ x: 3, y: NaN }, { series: 'b', window: 1 });
    chart.append(points(3, 2), { series: 'c' });
    frame();
    expect(stops()).toHaveLength(1);
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps the focus on the chart while it has no marks, and gives it to those that come', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 2) });
    circles(el)[1].focus();
    chart.append({ x: 2, y: NaN }, { window: 1 });
    frame();
    expect(circles(el)).toHaveLength(0);
    expect(document.activeElement).toBe(el.querySelector('svg'));
    expect(document.querySelector<HTMLElement>('[role="tooltip"]')!.style.opacity).toBe('0');
    chart.append(points(3, 3));
    frame();
    expect(circles(el).map((mark) => mark.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    expect(el.querySelector('svg')!.getAttribute('role')).toBe('group');
    const end = new KeyboardEvent('keydown', { key: 'End', bubbles: true });
    document.activeElement!.dispatchEvent(end);
    expect(document.activeElement).toBe(circles(el)[2]);
  });

  it('reuses an empty fixed-axis plot until a visible point returns', () => {
    const el = mount();
    const chart = new LineChart(el, {
      ...quiet,
      data: [{ x: 0, y: 1 }],
      xAxis: { min: 0, max: 1 },
      yAxis: { min: 0, max: 5 },
    });
    circles(el)[0].focus();
    chart.append({ x: 2, y: 1 }, { window: 1 });
    frame();
    expect(document.activeElement).toBe(el.querySelector('svg'));
    const area = el.querySelector('.cyber-chart__area');
    for (const x of [3, 4, 5]) {
      chart.append({ x, y: 1 }, { window: 1 });
      frame();
      expect(el.querySelector('.cyber-chart__area')).toBe(area);
      expect(circles(el)).toHaveLength(0);
    }
    vi.advanceTimersByTime(5000);
    expect(rows(el)).toEqual(['5']);
    chart.append({ x: 1, y: 2 }, { window: 1 });
    frame();
    expect(circles(el)).toHaveLength(1);
    expect(document.activeElement).toBe(circles(el)[0]);
    expect(circles(el)[0].getAttribute('aria-label')).toBe('1: 2');
    expect(el.querySelector('svg')!.getAttribute('role')).toBe('group');
    expect(rows(el)).toEqual(['1']);
  });

  it('clips streamed paths across fixed x and y bounds and removes the clip when in range', () => {
    const el = mount();
    const chart = new LineChart(el, {
      ...quiet,
      data: [
        { x: 0, y: 1 },
        { x: 1, y: 2 },
      ],
      xAxis: { min: 0, max: 2 },
      yAxis: { min: 0, max: 5 },
      showArea: true,
    });
    const paths = () => [...el.querySelectorAll('.cyber-chart__line, .cyber-chart__area-fill')];
    chart.append(
      [
        { x: 3, y: 1 },
        { x: 1, y: 6 },
      ],
      { window: 2 }
    );
    frame();
    expect(circles(el)).toHaveLength(0);
    expect(paths()).toHaveLength(2);
    expect(paths().every((path) => path.hasAttribute('clip-path'))).toBe(true);
    expect(el.querySelector('clipPath')).not.toBeNull();
    chart.append(
      [
        { x: 0, y: 1 },
        { x: 2, y: 5 },
      ],
      { window: 2 }
    );
    frame();
    expect(circles(el)).toHaveLength(2);
    expect(paths().every((path) => !path.hasAttribute('clip-path'))).toBe(true);
  });

  it('streams a line without points without describing it on every frame', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 3), showPoints: false });
    const table = el.querySelector('table');
    chart.append(points(3, 2));
    frame();
    expect(el.querySelector('table')).toBe(table);
  });

  it('follows the colour of the points that arrive', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 3) });
    chart.append({ x: 3, y: 1, color: '#ff2200' }, { window: 3 });
    frame();
    expect(circles(el).map((c) => c.style.fill)).toEqual([
      expect.stringContaining('--color-accent'),
      expect.stringContaining('--color-accent'),
      '#ff2200',
    ]);
    chart.append(points(4, 1), { window: 3 });
    frame();
    expect(circles(el)[1].style.fill).toBe('#ff2200');
    expect(circles(el)[2].style.fill).toContain('--color-accent');
  });

  it('rewrites the text for screen readers now and then, not on every frame', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 3) });
    const table = el.querySelector('table');
    const label = circles(el)[0].getAttribute('aria-label');
    for (let i = 3; i < 63; i++) {
      chart.append(points(i, 1), { window: 3 });
      frame();
      vi.advanceTimersByTime(16);
    }
    expect(el.querySelector('table')).toBe(table);
    expect(circles(el)[0].getAttribute('aria-label')).toBe(label);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(rows(el)).toEqual(['60', '61', '62']);
    expect(circles(el)[0].getAttribute('aria-label')).toBe('60: 4');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('writes the text of what it exports, without waiting', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 3) });
    chart.append({ x: 3, y: 90 });
    const svg = chart.toSVG();
    expect(svg).toContain('4 points. Series 1: min 0, max 90.');
    expect(svg).toContain('aria-label="3: 90"');
    expect(rows(el)).toEqual(['0', '1', '2', '3']);
    expect(vi.getTimerCount()).toBe(0);
    // The text goes on following the data
    chart.append({ x: 4, y: 91 });
    frame();
    vi.advanceTimersByTime(10_000);
    expect(el.querySelector('desc')!.textContent).toContain('5 points');
  });

  it('holds nothing after 10,000 appends or after destroy', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 20) });
    const nodes = () => document.querySelectorAll('*').length;
    const before = nodes();
    for (let i = 20; i < 10_020; i++) {
      chart.append(points(i, 1), { window: 20 });
      if (i % 50 === 0) {
        frame();
      }
    }
    frame();
    expect(nodes()).toBe(before);
    chart.append(points(0, 1));
    chart.destroy();
    expect(pending()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(() => chart.append(points(0, 1))).not.toThrow();
    expect(el.childNodes).toHaveLength(0);
  });

  it('survives missing values', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data: points(0, 3) });
    chart.append([
      { x: 3, y: NaN },
      { x: 4, y: null as unknown as number },
    ]);
    frame();
    expect(circles(el)).toHaveLength(3);
    expect(markup(el)).not.toContain('NaN');
    chart.append(points(5, 2), { window: 2 });
    frame();
    expect(circles(el)).toHaveLength(2);
  });
});

describe('Sparkline.append', () => {
  it('writes the text of what it exports, without waiting', () => {
    const chart = new Sparkline(mount(), { ...quiet, data: [1, 2, 3] });
    chart.append(9);
    expect(chart.toSVG()).toContain('from 1 to 9');
  });

  it('batches calls, keeps the window and leaves the given array alone', () => {
    const el = mount();
    const data = [1, 2, 3];
    const chart = new Sparkline(el, { ...quiet, data });
    const before = el.querySelector('desc')!.textContent;
    chart.append(4, { window: 3 });
    chart.append([5, 6], { window: 3 });
    expect(pending()).toBe(1);
    expect(chart.getData()).toEqual([4, 5, 6]);
    expect(data).toEqual([1, 2, 3]);
    frame();
    expect(el.querySelector('desc')!.textContent).toBe(before);
    vi.advanceTimersByTime(5000);
    expect(el.querySelector('desc')!.textContent).toContain('from 4 to 6');
  });

  it('does not replay the entry animation', () => {
    const el = mount();
    const chart = new Sparkline(el, { data: [1, 2, 3] });
    chart.append(4);
    frame();
    expect(el.querySelector<SVGElement>('.cyber-sparkline__line')!.style.transition).toBe('');
    chart.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
