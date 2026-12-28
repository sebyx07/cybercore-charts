// @vitest-environment happy-dom
/**
 * Zoom and pan on the x axis of the line chart: `zoom`, `zoomTo()`, `resetZoom()`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BarChart } from '../src/charts/BarChart';
import { LineChart } from '../src/charts/LineChart';

import { markup, mount, numbers, resetDocument, texts } from './helpers/dom';

import type { ChartEvent, DataPoint, LineChartOptions, ZoomEventData } from '../src/types';

/** A plot of 1000 by 200 pixels at the left edge of the page, and the 30 beside it for the button */
const plain = {
  animate: false,
  locale: 'en-US',
  glow: false,
  width: 1030,
  height: 200,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  zoom: true,
} as const;
/** 0 to 100, so a value is 10 pixels wide */
const hundred: DataPoint[] = Array.from({ length: 101 }, (_, x) => ({ x, y: x % 10 }));
const names: DataPoint[] = Array.from('abcdefghij', (x, y) => ({ x, y }));

let frames: Array<FrameRequestCallback | null> = [];
/** Runs the frames requested so far */
function frame(): void {
  const due = frames;
  frames = [];
  due.forEach((callback) => callback?.(performance.now()));
}

/** What the event says; the names and dates of other axes are compared as they are */
interface Range {
  from: number;
  to: number;
  zoomed: boolean;
}

const charts: LineChart[] = [];

function draw(options: Partial<LineChartOptions> = {}) {
  const el = mount(1030, 200);
  const chart = new LineChart(el, { ...plain, data: hundred, ...options });
  charts.push(chart);
  const svg = el.querySelector('svg')!;
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
    ...{ left: 0, top: 0, width: 1030, height: 200, right: 1030, bottom: 200, x: 0, y: 0 },
    toJSON: () => ({}),
  });
  const capture = vi.fn();
  svg.setPointerCapture = capture;
  const heard = vi.fn<(range: Range) => void>();
  /** Whether each event said that the gesture goes on */
  const active: boolean[] = [];
  chart.on('zoom', ({ data: { active: going, ...range } }: ChartEvent<ZoomEventData>) => {
    active.push(going);
    heard(range as Range);
  });
  return { el, chart, svg, heard, active, capture };
}

/** The x values of the points on screen */
const shown = (el: Element) =>
  [...el.querySelectorAll('.cyber-chart__point')].map(
    (mark) =>
    mark.getAttribute('aria-label')!.split(':')[0] // prettier-ignore
  );
/** First and last point on screen, by their place instead of the label, which follows later */
const ends = (el: Element) => {
  const places = numbers(el, '.cyber-chart__point', 'cx');
  return [places[0], places.at(-1), places.length].map((x) => Math.round(x!));
};

const pointer = (svg: Element, type: string, clientX: number, init: PointerEventInit = {}) =>
  svg.dispatchEvent(
    new PointerEvent(`pointer${type}`, {
      ...{ bubbles: true, isPrimary: true, clientX, clientY: 50, buttons: type === 'up' ? 0 : 1 },
      ...init,
    })
  );

function drag(svg: Element, from: number, to: number, init: PointerEventInit = {}): void {
  pointer(svg, 'down', from, init);
  pointer(svg, 'move', (from + to) / 2, init);
  pointer(svg, 'move', to, init);
  pointer(svg, 'up', to, init);
  frame();
}

function wheel(svg: Element, clientX: number, init: WheelEventInit): boolean {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  // happy-dom leaves out what a wheel event has of a mouse event
  Object.assign(event, { ctrlKey: false, metaKey: false, shiftKey: false, clientX, ...init });
  svg.dispatchEvent(event);
  frame();
  return event.defaultPrevented;
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }); // prettier-ignore
  target.dispatchEvent(event);
  frame();
  return event;
}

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
  charts.splice(0).forEach((chart) => chart.destroy());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('dragging', () => {
  it('shows the range that was dragged over, in either direction', () => {
    for (const [from, to] of [
      [200, 400],
      [400, 200],
    ]) {
      const { el, svg, heard } = draw();
      drag(svg, from, to);
      expect(heard.mock.calls).toEqual([[{ from: 20, to: 40, zoomed: true }]]);
      expect(ends(el)).toEqual([0, 1000, 21]);
    }
  });

  it('marks the range while it is dragged, and Escape gives it up', () => {
    const { el, svg, heard, capture } = draw();
    pointer(svg, 'down', 200);
    pointer(svg, 'move', 400);
    const [band] = el.querySelectorAll('.cyber-chart__zoom--band');
    expect(['x', 'width'].map((name) => Number(band.getAttribute(name)))).toEqual([200, 200]);
    expect(capture).toHaveBeenCalled();
    key(svg, 'Escape');
    expect(el.querySelectorAll('.cyber-chart__zoom--band')).toHaveLength(0);
    pointer(svg, 'up', 400);
    expect(heard).not.toHaveBeenCalled();
  });

  it('leaves clicks alone: a press that hardly moves is none', () => {
    const { el, chart, heard, capture } = draw();
    const clicked = vi.fn();
    chart.on('pointClick', clicked);
    const mark = el.querySelectorAll('.cyber-chart__point')[20];
    pointer(mark, 'down', 200);
    pointer(mark, 'move', 203);
    pointer(mark, 'up', 203);
    mark.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it('ends without a range when the browser scrolls, or the button went up elsewhere', () => {
    const { el, svg, heard } = draw();
    pointer(svg, 'down', 200, { pointerType: 'touch' });
    pointer(svg, 'move', 300, { pointerType: 'touch' });
    pointer(svg, 'cancel', 300);
    pointer(svg, 'down', 200);
    pointer(svg, 'move', 300);
    pointer(svg, 'move', 500, { buttons: 0 });
    pointer(svg, 'move', 600);
    pointer(svg, 'up', 600);
    expect(heard).not.toHaveBeenCalled();
    expect(el.querySelectorAll('.cyber-chart__zoom--band')).toHaveLength(0);
  });

  it('takes the first finger and the main button only', () => {
    const { svg, heard } = draw();
    drag(svg, 200, 400, { button: 2 });
    drag(svg, 200, 400, { isPrimary: false });
    expect(heard).not.toHaveBeenCalled();
  });

  it('leaves scrolling up and down to the finger, and does not select text', () => {
    const { svg, chart } = draw();
    expect(svg.style.touchAction).toBe('pan-y pinch-zoom');
    expect(svg.style.userSelect).toBe('none');
    chart.setOptions({ zoom: false });
    expect(svg.style.touchAction).toBe('');
    drag(svg, 200, 400);
    expect(numbers(svg, '.cyber-chart__point', 'cx')).toHaveLength(101);
  });

  it('moves a zoomed chart with Shift, with a finger, or always with drag: pan', () => {
    for (const [zoom, init] of [
      [true, { shiftKey: true }],
      [true, { pointerType: 'touch' }],
      [{ drag: 'pan' }, {}],
    ] as Array<[LineChartOptions['zoom'], PointerEventInit]>) {
      const { svg, chart, heard } = draw({ zoom });
      chart.zoomTo(40, 60);
      frame();
      // A tenth of the plot is 2 of the 20 shown
      drag(svg, 500, 400, init);
      expect(heard.mock.lastCall).toEqual([{ from: 42, to: 62, zoomed: true }]);
      drag(svg, 0, 1000, init);
      drag(svg, 0, 1000, init);
      drag(svg, 0, 1000, init);
      expect(heard.mock.lastCall).toEqual([{ from: 0, to: 20, zoomed: true }]);
    }
  });

  it('takes the keys with it, without a tooltip in the way', () => {
    const { el, chart, svg } = draw();
    const first = el.querySelector<SVGElement>('.cyber-chart__point')!;
    first.focus();
    drag(svg, 200, 400);
    expect(document.activeElement).toBe(svg);
    key(svg, 'Escape');
    expect(chart.toSVG()).not.toContain('zoom-track');
  });

  it('shows whole categories', () => {
    const { el, svg, heard } = draw({ data: names });
    // Ten names of 100 pixels: from the end of c into f
    pointer(svg, 'down', 290);
    pointer(svg, 'move', 510);
    const [band] = el.querySelectorAll('.cyber-chart__zoom--band');
    expect(['x', 'width'].map((name) => Number(band.getAttribute(name)))).toEqual([200, 400]);
    pointer(svg, 'up', 510);
    frame();
    expect(heard).toHaveBeenCalledWith({ from: 'c', to: 'f', zoomed: true });
    expect(ends(el)).toEqual([125, 875, 4]);
    expect(texts(el, '.cyber-chart__x-axis text')).toEqual(['c', 'd', 'e', 'f']);
  });

  it('gets dates back as dates', () => {
    const day = (i: number) => new Date(2026, 2, 1 + i);
    const data = hundred.map(({ x, y }) => ({ x: day(Number(x)), y }));
    const { svg, heard } = draw({ data: data.slice(0, 11) });
    drag(svg, 200, 500);
    expect(heard).toHaveBeenCalledWith({ from: day(2), to: day(5), zoomed: true });
  });

  it('always leaves two points to look at', () => {
    const { el, svg } = draw();
    drag(svg, 201, 208);
    expect(ends(el)).toEqual([0, 1000, 2]);
    // A single name has its neighbours
    const other = draw({ data: names });
    drag(other.svg, 410, 450);
    expect(ends(other.el)[2]).toBe(3);
  });
});

describe('the wheel', () => {
  it('scrolls the page without a modifier key', () => {
    const { svg, heard } = draw();
    expect(wheel(svg, 500, { deltaY: -100 })).toBe(false);
    expect(wheel(svg, 500, { deltaY: -100, shiftKey: true })).toBe(false);
    expect(heard).not.toHaveBeenCalled();
  });

  it('zooms at the pointer with Ctrl or Cmd, and moves with Shift', () => {
    for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
      const { svg, heard } = draw();
      expect(wheel(svg, 250, { deltaY: -50, ...init })).toBe(true);
      const { from, to } = heard.mock.lastCall![0];
      expect((25 - from) / (to - from)).toBeCloseTo(0.25);
      expect(to - from).toBeCloseTo(100 * Math.exp(-0.5));
      expect(wheel(svg, 250, { deltaY: 50, shiftKey: true })).toBe(true);
      expect(heard.mock.lastCall![0].from).toBeGreaterThan(from);
      expect(heard.mock.lastCall![0].to - heard.mock.lastCall![0].from).toBeCloseTo(to - from);
      for (let i = 0; i < 4; i++) {
        wheel(svg, 250, { deltaY: 5, deltaMode: 1, ...init });
      }
      expect(heard.mock.lastCall).toEqual([{ from: 0, to: 100, zoomed: false }]);
    }
  });

  it('is left to the page by wheel: false', () => {
    const { svg, heard } = draw({ zoom: { wheel: false } });
    expect(wheel(svg, 500, { deltaY: -100, ctrlKey: true })).toBe(false);
    expect(heard).not.toHaveBeenCalled();
    drag(svg, 200, 400);
    expect(heard).toHaveBeenCalled();
  });
});

describe('the way back', () => {
  it('is a double click, the button, Escape and resetZoom()', () => {
    const { el, svg, chart, heard } = draw();
    const button = () => el.querySelector('[role="button"]');
    const ways = [
      () => svg.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })),
      () => button()!.dispatchEvent(new MouseEvent('click', { bubbles: true })),
      () => key(svg, 'Escape'),
      () => chart.resetZoom(),
    ];
    for (const reset of ways) {
      expect(button()).toBeNull();
      chart.zoomTo(10, 20);
      frame();
      expect(button()!.getAttribute('aria-label')).toBe('Reset zoom');
      expect(ends(el)[2]).toBe(11);
      reset();
      frame();
      expect(heard.mock.lastCall).toEqual([{ from: 0, to: 100, zoomed: false }]);
      expect(ends(el)).toEqual([0, 1000, 101]);
    }
    heard.mockClear();
    ways.slice(2).forEach((reset) => reset());
    ways[0]();
    expect(heard).not.toHaveBeenCalled();
  });

  it('leaves the button out of what is exported, and puts it back', () => {
    const { el, chart } = draw();
    chart.zoomTo(10, 20);
    expect(chart.toSVG()).not.toContain('Reset zoom');
    expect(el.querySelectorAll('[role="button"]')).toHaveLength(1);
    // Without the option it is the page that zooms, and the page that resets
    const plain = draw({ zoom: false });
    plain.chart.zoomTo(10, 20);
    frame();
    expect(plain.el.querySelectorAll('[role="button"]')).toHaveLength(0);
    expect(ends(plain.el)[2]).toBe(11);
  });
});

describe('the keyboard', () => {
  const focused = () => document.activeElement!.getAttribute('aria-label');

  it('zooms at the focused point and keeps the focus on it', () => {
    const { el, heard } = draw();
    const mark = el.querySelectorAll<SVGElement>('.cyber-chart__point')[40];
    mark.focus();
    expect(focused()).toBe('40: 0');
    key(mark, '+');
    expect(heard.mock.lastCall).toEqual([{ from: 20, to: 70, zoomed: true }]);
    expect(focused()).toBe('40: 0');
    expect(document.querySelector('[role="tooltip"]')!.textContent).toContain('40: 0');
    key(document.activeElement!, '=');
    expect(heard.mock.lastCall).toEqual([{ from: 30, to: 55, zoomed: true }]);
    expect(focused()).toBe('40: 0');
    key(document.activeElement!, '-');
    expect(heard.mock.lastCall).toEqual([{ from: 20, to: 70, zoomed: true }]);
    key(document.activeElement!, '-');
    expect(heard.mock.lastCall).toEqual([{ from: 0, to: 100, zoomed: false }]);
    expect(focused()).toBe('40: 0');
    expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });

  it('moves with Shift and an arrow, and goes to the nearest point when its own leaves', () => {
    const { el, chart, heard } = draw();
    chart.zoomTo(40, 60);
    frame();
    el.querySelectorAll<SVGElement>('.cyber-chart__point')[2].focus();
    expect(focused()).toBe('42: 2');
    key(document.activeElement!, 'ArrowRight', { shiftKey: true });
    expect(heard.mock.lastCall).toEqual([{ from: 45, to: 65, zoomed: true }]);
    expect(focused()).toBe('45: 5');
    key(document.activeElement!, 'ArrowLeft', { shiftKey: true });
    expect(heard.mock.lastCall).toEqual([{ from: 40, to: 60, zoomed: true }]);
    // Without Shift they move between the points
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); // prettier-ignore
    expect(focused()).toBe('46: 6');
  });

  it('dismisses the tooltip first, then resets', () => {
    const { el, chart, heard } = draw();
    chart.zoomTo(40, 60);
    frame();
    el.querySelector<SVGElement>('.cyber-chart__point')!.focus();
    const tooltip = document.querySelector<HTMLElement>('[role="tooltip"]')!;
    expect(tooltip.style.opacity).toBe('1');
    key(document.activeElement!, 'Escape');
    expect(tooltip.style.opacity).toBe('0');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(key(document.activeElement!, 'Escape').defaultPrevented).toBe(true);
    expect(heard).toHaveBeenLastCalledWith({ from: 0, to: 100, zoomed: false });
  });

  it('reaches a chart without points: the chart itself is the tab stop', () => {
    const { svg, chart, heard } = draw({ showPoints: false });
    expect([svg.getAttribute('tabindex'), svg.getAttribute('role')]).toEqual(['0', 'group']);
    svg.focus();
    key(svg, '+');
    expect(heard).toHaveBeenCalledWith({ from: 25, to: 75, zoomed: true });
    expect(document.activeElement).toBe(svg);
    chart.setOptions({ zoom: false });
    expect([svg.getAttribute('tabindex'), svg.getAttribute('role')]).toEqual(['-1', 'img']);
  });

  it('leaves the shortcuts of the browser alone', () => {
    const { svg, heard } = draw();
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      expect(key(svg, '+', { [modifier]: true }).defaultPrevented).toBe(false);
    }
    expect(key(svg, 'x').defaultPrevented).toBe(false);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('zoomTo()', () => {
  it('works without the option, and before the first frame', () => {
    const { el, chart, heard } = draw({ zoom: false });
    chart.zoomTo(30, 10);
    expect(heard).toHaveBeenCalledWith({ from: 10, to: 30, zoomed: true });
    chart.toSVG();
    expect(ends(el)).toEqual([0, 1030, 21]);
    expect(el.querySelector('desc')!.textContent).toContain('Showing 10 to 30.');
    chart.zoomTo(10, 30);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('includes both names', () => {
    const { el, chart } = draw({ data: names });
    chart.zoomTo('c', 'e');
    chart.toSVG();
    expect(shown(el)).toEqual(['c', 'd', 'e']);
  });

  it('shows everything for what the axis does not have', () => {
    for (const [from, to] of [
      ['x', 'y'],
      ['a', 'j'],
      [1, 2],
    ]) {
      // prettier-ignore
      const { el, chart } = draw({ data: names });
      chart.zoomTo(from, to);
      chart.toSVG();
      expect(shown(el)).toHaveLength(10);
    }
    const { el, chart } = draw();
    for (const [from, to] of [
      [NaN, 5],
      [200, 300],
      [-50, -20],
      [-10, 500],
      ['a', 'b'],
    ]) {
      // prettier-ignore
      chart.zoomTo(from, to);
      chart.toSVG();
      expect(ends(el)).toEqual([0, 1000, 101]);
    }
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });

  it('survives data without a range', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const data of [[], [{ x: 1, y: 1 }], [{ x: 'a', y: 1 }], [{ x: NaN, y: 1 }]]) {
      const { el, chart, svg } = draw({ data });
      chart.zoomTo(0, 1);
      drag(svg, 200, 400);
      wheel(svg, 250, { deltaY: -50, ctrlKey: true });
      key(svg, '+');
      expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('follows an axis that runs backwards', () => {
    const { el, chart, svg, heard } = draw({ xAxis: { min: 100, max: 0 } });
    drag(svg, 200, 400);
    expect(heard).toHaveBeenCalledWith({ from: 60, to: 80, zoomed: true });
    chart.zoomTo(60, 80);
    expect(ends(el)).toEqual([1000, 0, 21]);
  });

  it('does nothing after destroy()', () => {
    const { chart } = draw();
    chart.zoomTo(10, 20);
    chart.destroy();
    frame();
    expect(() => chart.zoomTo(1, 2)).not.toThrow();
    expect(() => chart.resetZoom()).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('a zoomed chart', () => {
  it('fits the y axis to what it shows, the line at the edges included', () => {
    const data = hundred.map(({ x }) => ({ x, y: x === 50 ? 1000 : 10 }));
    const { el, chart } = draw({ data, padding: {} });
    const top = () => texts(el, '.cyber-chart__y-axis text').at(-1);
    expect(top()).toBe('1,000');
    chart.zoomTo(10, 40);
    frame();
    expect(top()).toBe('10');
    // Half way up to the spike
    chart.zoomTo(10, 49.5);
    frame();
    expect(top()).toBe('600');
    chart.setOptions({ yAxis: { max: 2000 } });
    expect(top()).toBe('2,000');
  });

  it('shows more detail of a long series', () => {
    const long = Array.from({ length: 20_000 }, (_, x) => ({ x, y: (x * 7919) % 1000 }));
    const { el, chart } = draw({ data: long });
    const corners = () => el.querySelector('.cyber-chart__line')!.getAttribute('d')!.split('L').length; // prettier-ignore
    expect(corners()).toBeLessThanOrEqual(1000);
    chart.zoomTo(5000, 5500);
    frame();
    // Every point, and the two before and after them that the line passes
    expect(ends(el)).toEqual([0, 1000, 501]);
    expect(corners()).toBe(505);
  });

  it('draws the same line as a chart of all the data, cut at the edges', () => {
    const { el, chart } = draw({ interpolation: 'smooth' });
    chart.zoomTo(40, 60);
    frame();
    const line = el.querySelector('.cyber-chart__line')!;
    expect(line.getAttribute('clip-path')).toMatch(/^url\(#cyber-chart-\d+-clip\)$/);
    const marks = numbers(el, '.cyber-chart__point', 'cx');
    expect(line.getAttribute('d')!.split('C')).toHaveLength(marks.length + 4);
  });

  it('names its axis on the same values while it moves', () => {
    const { el, chart } = draw({ padding: { bottom: 40 } });
    const ticks = () => texts(el, '.cyber-chart__x-axis text').map(Number);
    chart.zoomTo(40, 60);
    frame();
    expect(ticks()).toEqual([40, 44, 48, 52, 56, 60]);
    chart.zoomTo(41, 61);
    frame();
    expect(ticks()).toEqual([44, 48, 52, 56, 60]);
  });

  it('keeps its range through new options, a new size and new data', () => {
    const { el, chart, heard } = draw();
    chart.zoomTo(10, 20);
    chart.setOptions({ theme: 'green' });
    chart.resize(500, 100);
    chart.update(hundred.map(({ x, y }) => ({ x, y: y * 2 })));
    expect(shown(el)).toHaveLength(11);
    expect(heard).toHaveBeenCalledTimes(1);
    // Other data starts anew
    chart.update([
      { x: 500, y: 1 },
      { x: 600, y: 2 },
    ]);
    expect(shown(el)).toEqual(['500', '600']);
  });

  it('works with stacked series', () => {
    const data = ['a', 'b'].map((id) => ({ id, name: id, data: hundred }));
    const { el, chart } = draw({ data, stacked: true });
    chart.zoomTo(40, 50);
    frame();
    expect(el.querySelectorAll('.cyber-chart__point')).toHaveLength(22);
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });
});

describe('live data', () => {
  const next = (from: number, count = 1) =>
    Array.from({ length: count }, (_, i) => ({ x: from + i, y: 5 }));

  it('is followed by a view that ends with it', () => {
    const { el, chart, heard } = draw();
    chart.zoomTo(80, 100);
    frame();
    chart.append(next(101, 10));
    frame();
    expect(ends(el)).toEqual([0, 1000, 21]);
    chart.toSVG();
    expect(shown(el)[0]).toBe('90');
    expect(heard.mock.calls).toEqual([
      [{ from: 80, to: 100, zoomed: true }],
      [{ from: 90, to: 110, zoomed: true }],
    ]);
  });

  it('can be zoomed to a point that was added a moment ago, linked charts too', () => {
    const [a, b] = [draw({ syncGroup: 'new' }), draw({ syncGroup: 'new' })];
    [a, b].forEach(({ chart }) => chart.append(next(101, 4)));
    a.chart.zoomTo(90, 102);
    frame();
    expect(a.heard.mock.calls).toEqual([[{ from: 90, to: 102, zoomed: true }]]);
    expect([ends(a.el)[2], ends(b.el)[2]]).toEqual([13, 13]);
  });

  it('leaves any other view where it is, until its data goes', () => {
    const { el, chart } = draw();
    chart.zoomTo(10, 20);
    frame();
    chart.append(next(101, 5), { window: 101 });
    chart.toSVG();
    expect([shown(el)[0], shown(el).at(-1)]).toEqual(['10', '20']);
    chart.append(next(106, 10), { window: 101 });
    chart.toSVG();
    // 15 to 115 is left
    expect([shown(el)[0], shown(el).at(-1)]).toEqual(['15', '25']);
    chart.append(next(300, 101), { window: 101 });
    chart.toSVG();
    expect(shown(el)).toHaveLength(101);
  });

  it('keeps names in view that move to the start', () => {
    const { el, chart } = draw({ data: names });
    chart.zoomTo('d', 'f');
    frame();
    chart.append(
      [
        { x: 'k', y: 1 },
        { x: 'l', y: 1 },
      ],
      { window: 10 }
    );
    chart.toSVG();
    expect(shown(el)).toEqual(['d', 'e', 'f']);
    chart.zoomTo('k', 'l');
    chart.append([{ x: 'm', y: 1 }], { window: 10 });
    chart.toSVG();
    expect(shown(el)).toEqual(['l', 'm']);
  });

  it('does not take the button away under the pointer', () => {
    const { el, chart } = draw();
    chart.zoomTo(10, 20);
    frame();
    const button = el.querySelector('[role="button"]');
    chart.append(next(101));
    frame();
    expect(el.querySelector('[role="button"]')).toBe(button);
    expect(button!.isConnected).toBe(true);
  });
});

describe('linked charts', () => {
  it('show the same range, and only the first one says so', () => {
    const [a, b] = [draw({ syncGroup: 'zoom' }), draw({ syncGroup: 'zoom' })];
    const still = draw({ syncGroup: 'zoom', zoom: false });
    const other = draw({ syncGroup: 'other' });
    const bars = mount();
    const chart = new BarChart(bars, { animate: false, syncGroup: 'zoom', data: hundred });
    drag(a.svg, 200, 400);
    expect([a, b, still, other].map(({ el }) => ends(el)[2])).toEqual([21, 21, 101, 101]);
    expect([a, b].map(({ heard }) => heard.mock.calls.length)).toEqual([1, 0]);
    expect(bars.querySelectorAll('.cyber-chart__bar')).toHaveLength(101);
    b.chart.resetZoom();
    frame();
    expect([a, b].map(({ el }) => ends(el)[2])).toEqual([101, 101]);
    chart.destroy();
  });
});

describe('the range that the page is told', () => {
  const band = (el: Element) => {
    const [mark] = el.querySelectorAll('.cyber-chart__zoom--band');
    return mark && ['x', 'width'].map((name) => Math.round(Number(mark.getAttribute(name))));
  };

  it('is shared with the group before a handler hears of it, which may correct it', () => {
    const [a, b] = [draw({ syncGroup: 'limit' }), draw({ syncGroup: 'limit' })];
    a.chart.on('zoom', ({ data }: ChartEvent<Range>) => {
      if (data.zoomed && data.to - data.from < 20) a.chart.zoomTo(data.from, data.from + 20);
    });
    a.chart.zoomTo(40, 45);
    frame();
    expect(ends(b.el)).toEqual(ends(a.el));
    expect(ends(a.el)[2]).toBe(21);

    a.chart.on('zoom', ({ data }: ChartEvent<Range>) => data.zoomed && a.chart.resetZoom());
    a.chart.zoomTo(10, 60);
    frame();
    expect([ends(a.el)[2], ends(b.el)[2]]).toEqual([101, 101]);
  });

  it('says whether the gesture goes on, so a page can wait for its end', () => {
    const pan = draw();
    pan.chart.zoomTo(20, 40);
    expect(pan.active).toEqual([false]);
    drag(pan.svg, 500, 400, { shiftKey: true });
    expect(pan.active).toEqual([false, true, true, false]);
    const [, , last, end] = pan.heard.mock.calls;
    expect(end).toEqual(last);

    const select = draw();
    drag(select.svg, 200, 400);
    expect(select.active).toEqual([false]);

    const turned = draw();
    wheel(turned.svg, 500, { deltaY: -50, ctrlKey: true });
    wheel(turned.svg, 500, { deltaY: -50, ctrlKey: true });
    expect(turned.active).toEqual([true, true]);
    vi.advanceTimersByTime(1000);
    expect(turned.active).toEqual([true, true, false]);

    const gone = draw();
    wheel(gone.svg, 500, { deltaY: -50, ctrlKey: true });
    gone.chart.destroy();
    vi.advanceTimersByTime(1000);
    expect(gone.active).toEqual([true]);
  });

  it('is told when new data moves or ends it, once', () => {
    const { chart, heard, active } = draw({ data: hundred.slice(0, 50) });
    chart.zoomTo(40, 49);
    chart.append([{ x: 50, y: 1 }, { x: 51, y: 2 }]); // prettier-ignore
    frame();
    expect(heard.mock.lastCall).toEqual([{ from: 42, to: 51, zoomed: true }]);
    chart.setOptions({ lineWidth: 3 });
    chart.append({ x: 51.5, y: 1 }, { series: 'other' });
    chart.zoomTo(10, 20);
    chart.append({ x: 52, y: 1 });
    frame();
    const calls = heard.mock.calls.length;
    chart.append({ x: 53, y: 1 });
    frame();
    expect(heard).toHaveBeenCalledTimes(calls);
    chart.update(hundred.map(({ x, y }) => ({ x: Number(x) + 1000, y })));
    expect(heard.mock.lastCall).toEqual([{ from: 1000, to: 1100, zoomed: false }]);
    expect(active.at(-1)).toBe(false);
  });

  it('keeps the selection on what it is over while the chart draws again', () => {
    const { el, svg, chart } = draw();
    pointer(svg, 'down', 200);
    pointer(svg, 'move', 400);
    chart.setOptions({ lineWidth: 3 });
    expect(band(el)).toEqual([200, 200]);
    chart.append({ x: 101, y: 3 });
    frame();
    expect(band(el)).toEqual([198, 198]);

    const live = draw({ data: names });
    pointer(live.svg, 'down', 350);
    pointer(live.svg, 'move', 550);
    expect(band(live.el)).toEqual([300, 300]);
    live.chart.append([{ x: 'k', y: 1 }, { x: 'l', y: 1 }], { window: 10 }); // prettier-ignore
    frame();
    expect(band(live.el)).toEqual([100, 300]);
    pointer(live.svg, 'move', 351);
    pointer(live.svg, 'up', 351);
    expect(live.heard.mock.lastCall).toEqual([{ from: 'd', to: 'f', zoomed: true }]);
  });

  it('is not moved or ended by a second finger', () => {
    const { el, svg, heard } = draw();
    const second = { pointerId: 2, isPrimary: false, pointerType: 'touch' };
    pointer(svg, 'down', 200, { pointerId: 1 });
    pointer(svg, 'move', 400, { pointerId: 1 });
    pointer(svg, 'down', 700, second);
    pointer(svg, 'move', 800, second);
    expect(band(el)).toEqual([200, 200]);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      svg.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: 800, ...second }));
    }
    expect(band(el)).toEqual([200, 200]);
    expect(heard).not.toHaveBeenCalled();
    pointer(svg, 'move', 500, { pointerId: 1 });
    pointer(svg, 'up', 500, { pointerId: 1 });
    expect(heard.mock.calls).toEqual([[{ from: 20, to: 50, zoomed: true }]]);
  });

  it('ends when the chart loses all of its data', () => {
    const { chart, heard } = draw();
    chart.zoomTo(20, 40);
    chart.update([]);
    expect(heard.mock.lastCall).toEqual([{ from: NaN, to: NaN, zoomed: false }]);
    chart.update(hundred);
    expect(heard).toHaveBeenCalledTimes(2);
    expect(draw({ data: [] }).heard).not.toHaveBeenCalled();
  });

  it('ends a selection when the browser takes the pointer away', () => {
    const { el, svg, heard } = draw();
    pointer(svg, 'down', 200);
    pointer(svg, 'move', 400);
    const lose = (from: Element) =>
      from.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true }));
    // A finger is captured by what it touches first, until the chart takes over
    lose(el.querySelector('.cyber-chart__point')!);
    expect(band(el)).toEqual([200, 200]);
    lose(svg);
    expect(band(el)).toBeUndefined();
    pointer(svg, 'up', 400);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('a view of categories', () => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((x, y) => ({ x, y }));

  it('stays on its names when others come before them', () => {
    const { el, chart, heard } = draw({ data: months });
    chart.zoomTo('Mar', 'May');
    chart.update([{ x: 'Dec', y: 4 }, ...months]);
    expect(shown(el)).toEqual(['Mar', 'Apr', 'May']);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('ends when its names are replaced', () => {
    for (const [from, to] of [
      ['Mar', 'May'],
      ['Apr', 'Jun'],
    ]) {
      // prettier-ignore
      const { el, chart, heard } = draw({ data: months });
      chart.zoomTo(from, to);
      chart.update(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((x, y) => ({ x, y })));
      expect(shown(el)).toHaveLength(6);
      expect(heard.mock.lastCall).toEqual([{ from: 'Mon', to: 'Sat', zoomed: false }]);
    }
  });
});

describe('data that a page loads for the range', () => {
  it('is drawn at once, without the entry animation', () => {
    const { el, chart } = draw({ animate: true });
    const line = () => el.querySelector('.cyber-chart__point')!.getAttribute('style') ?? '';
    const finer = Array.from({ length: 201 }, (_, i) => ({ x: i / 2, y: i % 7 }));
    chart.zoomTo(10, 20);
    frame();
    chart.setOptions({ data: finer });
    expect(line()).not.toContain('opacity: 0');
    expect(ends(el)[2]).toBe(21);
    chart.update(hundred);
    expect(line()).not.toContain('opacity: 0');
    chart.resetZoom();
    frame();
    chart.setOptions({ data: finer });
    expect(line()).toContain('opacity: 0');
  });
});

describe('zoom switched on and off', () => {
  it('shows everything again when it is switched off, also after zoomTo()', () => {
    const { el, chart, svg, heard } = draw();
    drag(svg, 200, 400);
    chart.setOptions({ zoom: false });
    expect(ends(el)).toEqual([0, 1030, 101]);
    expect(heard.mock.lastCall).toEqual([{ from: 0, to: 100, zoomed: false }]);
    chart.zoomTo(10, 20);
    chart.setOptions({ lineWidth: 3 });
    expect(ends(el)[2]).toBe(11);
  });

  it('takes the range of its group again when it is switched on again', () => {
    const [a, b] = [draw({ syncGroup: 'again' }), draw({ syncGroup: 'again' })];
    a.chart.zoomTo(20, 40);
    frame();
    a.chart.setOptions({ zoom: false });
    // Out of the shared range, it leaves the others where they are
    expect([ends(a.el)[2], ends(b.el)[2]]).toEqual([101, 21]);
    a.chart.setOptions({ zoom: true });
    frame();
    expect(ends(a.el)[2]).toBe(21);
    b.chart.resetZoom();
    frame();
    expect(ends(a.el)[2]).toBe(101);
  });

  it('takes the range of a group that it joins', () => {
    const first = draw({ syncGroup: 'late' });
    first.chart.zoomTo(10, 20);
    const late = draw({ syncGroup: 'late' });
    frame();
    expect(ends(late.el)[2]).toBe(11);
    const other = draw();
    other.chart.zoomTo(50, 90);
    other.chart.setOptions({ syncGroup: 'late' });
    frame();
    expect(ends(other.el)[2]).toBe(11);
    expect(late.heard).not.toHaveBeenCalled();
    expect(draw({ syncGroup: 'late', zoom: false }).el.querySelectorAll('circle')).toHaveLength(
      101
    );
  });
});

describe('small print of a zoom', () => {
  it('reaches back to the data from an empty stretch of the axis', () => {
    const { el, svg, heard } = draw({ xAxis: { max: 200 } });
    drag(svg, 700, 900);
    expect(heard).toHaveBeenCalledWith({ from: 99, to: 180, zoomed: true });
    expect(ends(el)[2]).toBe(2);
    const early = draw({ xAxis: { min: -100 } });
    drag(early.svg, 100, 300);
    expect(early.heard).toHaveBeenCalledWith({ from: -80, to: 1, zoomed: true });
    expect(ends(early.el)[2]).toBe(2);
    // All of a range beside the axis is out of reach, a single point is not
    for (const [from, to, count] of [
      [-90, -20, 101],
      [200, 300, 101],
      [100, 100, 2],
      [0, 0, 2],
    ]) {
      // prettier-ignore
      const beside = draw();
      beside.chart.zoomTo(from, to);
      frame();
      expect(ends(beside.el)[2]).toBe(count);
    }
    // One point at the end of what is selected needs one more
    const last = draw({ xAxis: { max: 200 } });
    drag(last.svg, 498, 900);
    expect(last.heard).toHaveBeenCalledWith({ from: 99, to: 180, zoomed: true });
    const lone = draw({ data: [{ x: 5, y: 1 }], xAxis: { min: 0, max: 100 } });
    drag(lone.svg, 500, 900);
    expect(lone.heard).toHaveBeenCalledWith({ from: 5, to: 90, zoomed: true });
  });

  it('zooms at the point at zero too', () => {
    const { el, svg } = draw();
    const first = el.querySelector<SVGElement>('.cyber-chart__point')!;
    first.focus();
    key(first, '+');
    expect(shown(el)[0]).toBe('0');
    expect(document.activeElement!.getAttribute('aria-label')).toMatch(/^0:/);
    expect(svg.contains(document.activeElement)).toBe(true);
  });

  it('moves to the right with Shift and the right arrow on a reversed axis too', () => {
    const { chart, svg, heard } = draw({ xAxis: { min: 100, max: 0 } });
    chart.zoomTo(40, 60);
    frame();
    svg.focus();
    key(svg, 'ArrowRight', { shiftKey: true });
    expect(heard.mock.lastCall).toEqual([{ from: 35, to: 55, zoomed: true }]);
    wheel(svg, 500, { deltaY: 50, shiftKey: true });
    expect(heard.mock.lastCall![0].from).toBeLessThan(35);
  });

  it('leaves the keys alone with `keyboard: false`', () => {
    const { svg, heard } = draw({ keyboard: false });
    drag(svg, 200, 400);
    expect([key(svg, '+'), key(svg, 'Escape')].map((event) => event.defaultPrevented)).toEqual([false, false]); // prettier-ignore
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('is in the description at once, and after a pan when it ends', () => {
    const { el, chart, svg } = draw({ showPoints: false });
    const said = () => el.querySelector('desc')!.textContent;
    chart.zoomTo(10, 20);
    frame();
    expect(said()).toContain('Showing 10 to 20.');
    pointer(svg, 'down', 500, { shiftKey: true });
    pointer(svg, 'move', 400, { shiftKey: true });
    frame();
    expect(said()).toContain('Showing 10 to 20.');
    pointer(svg, 'up', 400, { shiftKey: true });
    expect(said()).toContain('Showing 11 to 21.');
  });

  it('is not described by linked charts at every step', () => {
    const [a, b] = [draw({ syncGroup: 'said' }), draw({ syncGroup: 'said' })];
    const said = (el: Element) => el.querySelector('desc')!.textContent;
    a.chart.zoomTo(10, 20);
    frame();
    expect(said(a.el)).toContain('Showing 10 to 20.');
    expect(ends(b.el)[2]).toBe(11);
    expect(said(b.el)).not.toContain('Showing');
    vi.advanceTimersByTime(5000);
    expect(said(b.el)).toContain('Showing 10 to 20.');
  });

  it('is a group for assistive tech with or without points, whatever is written later', () => {
    const { chart, svg } = draw({ showPoints: false });
    chart.append({ x: 101, y: 3 });
    frame();
    vi.advanceTimersByTime(10_000);
    expect([svg.getAttribute('role'), svg.getAttribute('tabindex')]).toEqual(['group', '0']);
  });

  it('has its button beside the plot, where it covers no point', () => {
    for (const options of [
      {},
      { padding: { right: 0 } },
      { legend: { position: 'right' } },
    ] as const) {
      const { el, chart } = draw({ padding: {}, ...options, data: [{ id: 'a', name: 'A', data: hundred }, { id: 'b', name: 'B', data: hundred }] }); // prettier-ignore
      chart.zoomTo(10, 20);
      frame();
      const button = el.querySelector('[role="button"]')!;
      const [left] = /[\d.]+/.exec(button.getAttribute('transform')!)!;
      const plot = /[\d.]+/.exec(
        el.querySelector('.cyber-chart__axes')!.getAttribute('transform')!
      )!;
      const end = Number(plot[0]) + Math.max(...numbers(el, '.cyber-chart__axis-line', 'x2'));
      expect(Number(left)).toBeGreaterThanOrEqual(end + 4);
      expect(Number(left) + 24).toBeLessThanOrEqual(1030);
      // Forced colours reach the surface of a chart, not that of a tooltip
      expect(button.getAttribute('style')).toContain('--color-bg-primary');
    }
  });

  it('makes room for a line that passes through from right to left', () => {
    const across = [{ x: 100, y: 1000 }, { x: 0, y: 1000 }]; // prettier-ignore
    const inside = [{ x: 40, y: 1 }, { x: 60, y: 1 }]; // prettier-ignore
    for (const data of [across, [...across].reverse()]) {
      const lines = [{ id: 'a', name: 'A', data }, { id: 'b', name: 'B', data: inside }]; // prettier-ignore
      const { el, chart } = draw({ data: lines, padding: {} });
      chart.zoomTo(40, 60);
      frame();
      expect(texts(el, '.cyber-chart__y-axis text').at(-1)).toBe('1,000');
    }
  });

  it('shows the line in full where it enters the plot', () => {
    const steep = [{ x: 0, y: 1 }, { x: 10, y: 1e6 }, { x: 20, y: 1e6 }]; // prettier-ignore
    const values = (options: Partial<LineChartOptions>) => {
      const { el, chart } = draw({ data: steep, padding: {}, ...options });
      chart.zoomTo(5, 20);
      frame();
      expect(el.querySelector('[clip-path]')).not.toBeNull();
      return texts(el, '.cyber-chart__y-axis text');
    };
    // Straight in powers of ten: 1,000 half way
    expect(values({ yAxis: { scale: 'log' } })[0]).toBe('1K');
    expect(values({ yAxis: { min: undefined }, interpolation: 'stepBefore' })[0]).toBe('0');
    const low = (interpolation: LineChartOptions['interpolation']) => {
      const data = [{ x: 0, y: -90 }, { x: 10, y: -10 }, { x: 20, y: -10 }]; // prettier-ignore
      const { el, chart } = draw({ data, padding: {}, interpolation });
      chart.zoomTo(3, 20);
      frame();
      return Number(texts(el, '.cyber-chart__y-axis text')[0]);
    };
    expect(low('stepAfter')).toBeLessThanOrEqual(-90);
    expect(low('step')).toBeLessThanOrEqual(-90);
    expect(low('stepBefore')).toBe(-10);
  });
});

describe('rare cases of a zoom', () => {
  /** How far the points are from the left edge, in pixels */
  const places = (el: Element) => numbers(el, '.cyber-chart__point', 'cx').map(Math.round);

  it('ends the gesture when a handler switches zoom off in the middle of it', () => {
    const { el, chart, svg, active } = draw();
    chart.zoomTo(40, 60);
    frame();
    chart.on('zoom', ({ data }: ChartEvent<ZoomEventData>) => {
      if (data.active) chart.setOptions({ zoom: false });
    });
    drag(svg, 500, 400, { shiftKey: true });
    expect(ends(el)[2]).toBe(101);
    active.length = 0;
    chart.zoomTo(10, 20);
    expect(active).toEqual([false]);
    chart.setOptions({ zoom: true });
    pointer(svg, 'move', 300);
    frame();
    expect(ends(el)[2]).toBe(11);
  });

  it('counts only the points between a fixed min and max', () => {
    const data = [39, 40, 60, 70].map((x) => ({ x, y: 1 }));
    for (const [from, to] of [
      [39, 45],
      [55, 70],
      [30, 80],
    ]) {
      // prettier-ignore
      const { el, chart } = draw({ data, xAxis: { min: 40, max: 60 } });
      chart.zoomTo(from, to);
      frame();
      expect(places(el)).toEqual([0, 1000]);
    }
  });

  it('moves linked names as far as those of the first chart', () => {
    const [a, b] = [draw({ data: names, syncGroup: 'names' }), draw({ data: names, syncGroup: 'names' })]; // prettier-ignore
    a.chart.zoomTo('c', 'g');
    frame();
    a.svg.focus();
    key(a.svg, 'ArrowRight', { shiftKey: true });
    expect(places(a.el)[0]).toBe(50);
    expect(places(b.el)).toEqual(places(a.el));
    key(a.svg, '+');
    expect(places(b.el)).toEqual(places(a.el));
    const late = draw({ data: names, syncGroup: 'names' });
    frame();
    expect(places(late.el)).toEqual(places(a.el));
  });

  it('keeps a gap outside the view when a line comes back from there', () => {
    const xs = [40, 50, 60, 70, 80, null, null, null, null, null, 0, 10, 20, 30, 40, 50];
    const data = xs.map((x, i) => (x === null ? { x: 80 + i, y: null as unknown as number } : { x, y: i })); // prettier-ignore
    const { el, chart } = draw({ data });
    chart.zoomTo(40, 60);
    frame();
    const path = el.querySelector('.cyber-chart__line')!.getAttribute('d')!;
    expect(path.split('M').filter(Boolean)).toHaveLength(2);
  });

  it('stays where it is when the end of the axis is set, and goes when it is beyond that', () => {
    const { el, chart } = draw();
    const range = () => {
      const [from, to] = [shown(el)[0], shown(el).at(-1)];
      return [from, to].map(Number);
    };
    chart.zoomTo(80, 100);
    chart.setOptions({ xAxis: { max: 200 } });
    expect(range()).toEqual([80, 100]);
    chart.setOptions({ xAxis: {} });
    expect(range()).toEqual([80, 100]);
    chart.append({ x: 110, y: 1 });
    chart.toSVG();
    expect(range()).toEqual([90, 110]);
    chart.setOptions({ xAxis: { max: 110 } });
    chart.append({ x: 120, y: 1 });
    chart.toSVG();
    expect(range()).toEqual([90, 110]);
    chart.setOptions({ xAxis: { max: 50 } });
    expect(ends(el)[2]).toBe(51);
    // Shorter data takes the view along, as longer data does
    const shorter = draw();
    shorter.chart.zoomTo(80, 100);
    shorter.chart.update(hundred.slice(0, 51));
    expect(ends(shorter.el)[2]).toBe(21);
  });

  it('hands its range to a chart that joins, also past one that cannot show it', () => {
    const far = draw({ syncGroup: 'far', data: hundred.map(({ x, y }) => ({ x: Number(x) + 200, y })) }); // prettier-ignore
    const near = draw({ syncGroup: 'far' });
    near.chart.zoomTo(20, 40);
    frame();
    expect([ends(far.el)[2], ends(near.el)[2]]).toEqual([101, 21]);
    const late = draw({ syncGroup: 'far' });
    frame();
    expect(ends(late.el)[2]).toBe(21);
  });
});
