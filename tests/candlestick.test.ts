// @vitest-environment happy-dom
/**
 * CandlestickChart: candle geometry, direction, missing sessions,
 * downsampling, volume, keyboard and edge-case data.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CandlestickChart } from '../src/charts/CandlestickChart';
import { createChart } from '../src/index';

import { markup, mount, press, resetDocument, texts } from './helpers/dom';

import type { CandlestickChartOptions, CandlestickPoint, ChartEvent } from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const CANDLE = '.cyber-chart__candle';

function session(x: CandlestickPoint['x'], open = 10, close = 12, volume?: number) {
  return {
    x,
    open,
    high: Math.max(open, close) + 1,
    low: Math.min(open, close) - 1,
    close,
    ...(volume === undefined ? {} : { volume }),
  };
}

/** December 2026: the 7th is a Monday */
const on = (date: number, hours = 0, minutes = 0) => new Date(2026, 11, date, hours, minutes);

function draw(data: CandlestickPoint[], options: Partial<CandlestickChartOptions> = {}) {
  const el = mount();
  const chart = new CandlestickChart(el, { ...quiet, data, ...options });
  return { el, chart };
}

function labels(el: Element): string[] {
  return [...el.querySelectorAll(CANDLE)].map((mark) => mark.getAttribute('aria-label') ?? '');
}

/** Width of each hatched gap, in slots */
function gaps(el: Element): number[] {
  const slot = Number(el.querySelector(`${CANDLE} rect`)?.getAttribute('width'));
  const d = el.querySelector('.cyber-chart__gap')?.getAttribute('d') ?? '';
  return [...d.matchAll(/h([\d.]+)v/g)].map(([, width]) => Math.round(Number(width) / slot));
}

/** Top and bottom of the wick and of the body, from the path of a candle */
function geometry(mark: Element) {
  const d = mark.querySelector('.cyber-chart__candle-body')?.getAttribute('d') ?? '';
  const [, high, top, bottom, low] = (
    /^M[\d.]+ ([\d.]+)V([\d.]+)M[\d.]+ ([\d.]+)V([\d.]+)M/.exec(d) ?? []
  ).map(Number);
  return { high, top, bottom, low };
}

beforeEach(() => {
  resetDocument();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('candles', () => {
  it('span low to high, with the body from open to close', () => {
    const { el } = draw([{ x: 'a', open: 20, high: 40, low: 10, close: 30 }], {
      yAxis: { min: 0, max: 50 },
      height: 170,
      padding: { top: 30, bottom: 40 },
    });

    // 100 pixels for 50 units
    expect(geometry(el.querySelector(CANDLE) as Element)).toEqual({
      high: 20,
      top: 40,
      bottom: 60,
      low: 80,
    });
  });

  it('differ by fill as well as by colour', () => {
    const { el } = draw([session('up', 10, 12), session('down', 12, 10), session('flat', 11, 11)]);

    const [up, down, flat] = [...el.querySelectorAll<SVGElement>(CANDLE)].map((mark) => ({
      stroke: mark.style.getPropertyValue('stroke'),
      fill: Number(mark.querySelector('.cyber-chart__candle-body')?.getAttribute('fill-opacity')),
    }));
    expect(up.stroke).toContain('--cyber-green-500');
    expect(down.stroke).toContain('--cyber-magenta-500');
    expect(up.fill).toBeLessThan(0.2);
    expect(down.fill).toBe(1);
    expect(flat).toEqual(up);
    expect(labels(el)[1]).toContain('down');
  });

  it('swap hues for markets where red is up', () => {
    const { el } = draw([session('up')], { upTheme: 'magenta', downTheme: 'green' });

    expect(el.querySelector<SVGElement>(CANDLE)?.style.getPropertyValue('stroke')).toContain(
      '--cyber-magenta-500'
    );
  });

  it('keep the wick around the body when high and low disagree with it', () => {
    const { el } = draw([{ x: 'a', open: 20, high: 22, low: 21, close: 30 }]);

    const { high, top, bottom, low } = geometry(el.querySelector(CANDLE) as Element);
    expect(high).toBe(top);
    expect(low).toBe(bottom);
  });

  it('are ordered by time whatever the order of the data', () => {
    const data = [session(on(9)), session(on(7)), session(on(8))];
    const { el } = draw(data);

    expect(labels(el).map((label) => label.slice(0, 5))).toEqual(['Dec 7', 'Dec 8', 'Dec 9']);
    expect(data[0].x).toEqual(on(9));
  });

  it('stay inside the price area of a fixed axis', () => {
    const { el } = draw([{ x: 'a', open: 5, high: 100, low: -100, close: 6 }], {
      yAxis: { min: 0, max: 10 },
    });

    const { high, low } = geometry(el.querySelector(CANDLE) as Element);
    expect(high).toBe(0);
    expect(low).toBe(230);
  });
});

describe('missing sessions', () => {
  it('leave a gap on a weekday, not on a weekend', () => {
    // Thursday 3rd, Friday 4th, Monday 7th, then Thursday 10th
    const { el } = draw([on(3), on(4), on(7), on(10)].map((date) => session(date)));

    expect(gaps(el)).toEqual([2]);
    expect(el.querySelector('desc')?.textContent).toContain('4 sessions, Dec 3, 2026 to Dec 10');
    expect(el.querySelector('desc')?.textContent).toContain('2 missing');
  });

  it('count weekends when the data trades on them', () => {
    // Friday, Saturday, then Tuesday
    const { el } = draw([on(4), on(5), on(8)].map((date) => session(date)));

    expect(gaps(el)).toEqual([2]);
  });

  it('count weekdays across several weeks', () => {
    // Monday 7th to Monday 21st with one neighbour: nine weekdays, drawn as five
    const { el } = draw([on(4), on(7), on(8), on(9), on(11)].map((date) => session(date)));
    expect(gaps(el)).toEqual([1]);

    const long = draw([on(7), on(8), on(22)].map((date) => session(date))).el;
    expect(gaps(long)).toEqual([5]);
    expect(gaps(long)).toEqual([5]);
    expect(long.querySelector('desc')?.textContent).toContain('9 missing');
  });

  it('are found inside a trading day but not between two', () => {
    const { el } = draw(
      [on(7, 9), on(7, 9, 30), on(7, 11), on(8, 9), on(8, 9, 30)].map((date) => session(date))
    );

    // 10:00 and 10:30 are missing; the night is not
    expect(gaps(el)).toEqual([2]);
    expect(labels(el)[2]).toMatch(/^Dec 7, 2026, 11:00/);
  });

  it('come from sessions without four prices', () => {
    const { el } = draw([session('a'), { ...session('b'), close: NaN }, session('c')]);

    expect(labels(el)).toHaveLength(2);
    expect(gaps(el)).toEqual([1]);
    expect(el.querySelector('desc')?.textContent).toContain('1 missing');
  });

  it('close up when gaps are off', () => {
    const { el } = draw([session(1), session(2), session(9), { ...session(10), low: NaN }], {
      showGaps: false,
    });

    expect(gaps(el)).toEqual([]);
    expect(labels(el)).toHaveLength(3);
  });
});

describe('downsampling', () => {
  const long = Array.from({ length: 1000 }, (_, i) => session(i, 50, 51, 2));
  long[333] = { x: 333, open: 50, high: 90, low: 49, close: 51, volume: 2 };
  long[777] = { x: 777, open: 50, high: 52, low: 3, close: 51, volume: 2 };

  it('merges neighbours into candles that keep highs, lows, open, close and volume', () => {
    const { el, chart } = draw(long, { maxPoints: 10 });
    const merged: Array<{ point: CandlestickPoint; sessions: CandlestickPoint[] }> = [];
    chart.on('barClick', (event: ChartEvent<(typeof merged)[number]>) => merged.push(event.data));
    el.querySelectorAll(CANDLE).forEach((mark) => press(mark, 'Enter'));

    expect(merged).toHaveLength(10);
    expect(merged[3].point).toEqual({
      x: 300,
      open: 50,
      high: 90,
      low: 49,
      close: 51,
      volume: 200,
    });
    expect(merged[7].point.low).toBe(3);
    expect(merged[3].sessions).toHaveLength(100);
    expect(labels(el)[3]).toMatch(/^300 – 399: up/);
  });

  it('gives each candle at least 4 pixels by default', () => {
    const { el } = draw(long, { width: 480 });

    expect(labels(el).length).toBeLessThanOrEqual(100);
    expect(labels(el).some((label) => label.includes('high 90'))).toBe(true);
    expect(labels(el).some((label) => label.includes('low 3'))).toBe(true);
  });

  it('can be turned off', () => {
    expect(labels(draw(long, { maxPoints: 0 }).el)).toHaveLength(1000);
    expect(labels(draw(long, { maxPoints: Infinity }).el)).toHaveLength(1000);
  });

  it('lists every session in the table', () => {
    const { el } = draw(long.slice(0, 200), { maxPoints: 10 });

    expect(el.querySelectorAll('tbody tr')).toHaveLength(200);
    expect(texts(el, 'thead th')).toEqual(['Session', 'Open', 'High', 'Low', 'Close', 'Volume']);
  });
});

describe('volume', () => {
  const data = [session('a', 10, 12, 100), session('b', 12, 10, 50), session('c', 10, 11)];

  it('draws bars from the bottom, in proportion', () => {
    const { el } = draw(data);

    const bars = [...el.querySelectorAll('.cyber-chart__volume')].map((bar) => ({
      height: Number(bar.getAttribute('height')),
      bottom: Number(bar.getAttribute('y')) + Number(bar.getAttribute('height')),
    }));
    expect(bars).toHaveLength(2);
    expect(bars[0].height).toBeCloseTo(bars[1].height * 2);
    expect(bars[0].bottom).toBeCloseTo(230);
    // Prices end above the bars
    const lowest = Math.max(...[...el.querySelectorAll(CANDLE)].map((mark) => geometry(mark).low));
    expect(lowest).toBeLessThan(230 - bars[0].height);
  });

  it('gives the space back to the prices when off or absent', () => {
    expect(draw(data, { showVolume: false }).el.querySelector('.cyber-chart__volume')).toBeNull();
    const { el } = draw([session('a'), { ...session('b'), volume: -5 }]);
    expect(el.querySelector('.cyber-chart__volume')).toBeNull();
    expect(texts(el, 'thead th')).not.toContain('Volume');
  });
});

describe('x axis', () => {
  const data = [session(on(7)), session(on(8)), { ...session(on(9)), close: NaN }, session(on(10))];

  it.each([false, true])('does not format hidden labels with grid %s', (showGrid) => {
    const formatLabel = vi.fn(() => 'formatted');
    const { el } = draw(data, { xAxis: { showLabels: false, showGrid, formatLabel } });
    const grids = el.querySelectorAll('.cyber-chart__axes line[stroke-dasharray="4 4"][x1="0"]');
    const vertical = [
      ...el.querySelectorAll('.cyber-chart__axes line[stroke-dasharray="4 4"]'),
    ].filter((line) => line.getAttribute('x1') === line.getAttribute('x2'));

    expect(formatLabel).not.toHaveBeenCalled();
    expect(texts(el, '.cyber-chart__tick-label[text-anchor="middle"]')).toEqual([]);
    expect(vertical.length).toBe(showGrid ? 3 : 0);
    expect(grids.length).toBeGreaterThan(0);
    expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
  });

  it.each([false, true])(
    'does not format labels when the axis is hidden with grid %s',
    (showGrid) => {
      const formatLabel = vi.fn(() => 'formatted');
      const { el } = draw(data, { xAxis: { show: false, showGrid, formatLabel } });

      expect(formatLabel).not.toHaveBeenCalled();
      expect(texts(el, '.cyber-chart__tick-label[text-anchor="middle"]')).toEqual([]);
    }
  );

  it('formats visible date labels', () => {
    const formatLabel = vi.fn(() => 'formatted');
    const { el } = draw(data, { xAxis: { showLabels: true, formatLabel } });

    expect(formatLabel).toHaveBeenCalledWith(on(7));
    expect(texts(el, '.cyber-chart__tick-label[text-anchor="middle"]')).toContain('formatted');
  });
});

describe('interaction', () => {
  it('projects the focused session onto the price axis', () => {
    const { el } = draw([session('a', 10, 12), session('b', 12, 14)], {
      formatValue: (value) => `$${value}`,
    });
    const [first, second] = el.querySelectorAll<SVGElement>(CANDLE);

    first.focus();
    expect(texts(el, '.cyber-chart__crosshair-label')).toEqual(['$12']);
    press(first, 'ArrowRight');
    expect(document.activeElement).toBe(second);
    expect(texts(el, '.cyber-chart__crosshair-label')).toEqual(['$14']);
    second.blur();
    expect(texts(el, '.cyber-chart__crosshair-label')).toEqual([]);
  });

  it('shows prices and the change with an arrow in the tooltip', () => {
    const { el } = draw([session('a', 10, 9)]);
    el.querySelector<SVGElement>(CANDLE)?.focus();

    const tooltip = document.querySelector('[role="tooltip"]')?.textContent ?? '';
    expect(tooltip).toContain('▼ -10%');
    expect(tooltip).toMatch(/Open10High11Low8/);
  });

  it('hands the session to a tooltip formatter', () => {
    const formatter = vi.fn(() => 'custom');
    const point = { ...session('a'), meta: { note: 'split' } };
    draw([point], { tooltip: { formatter } }).el.querySelector<SVGElement>(CANDLE)?.focus();

    expect(formatter).toHaveBeenCalledWith(
      expect.objectContaining({
        x: 'a',
        y: 12,
        meta: expect.objectContaining({ open: 10, high: 13, note: 'split' }) as unknown,
      })
    );
  });
});

describe('motion and contrast', () => {
  it('fades in unless the page asks for less motion', () => {
    const moving = () =>
      draw([session('a'), session('b')], { animate: true }).el.querySelectorAll(
        'svg [style*="transition"]'
      ).length;

    expect(moving()).toBeGreaterThan(0);
    document.documentElement.setAttribute('data-motion', 'reduce');
    expect(moving()).toBe(0);
  });

  it('drops the glow in high contrast', () => {
    const glowing = () => {
      const { el } = draw([session('a'), session('b')]);
      el.querySelector<SVGElement>('[data-item="0"]')?.focus();
      return el.querySelectorAll('[filter]').length;
    };

    expect(glowing()).toBeGreaterThan(0);
    document.documentElement.setAttribute('data-contrast', 'high');
    expect(glowing()).toBe(0);
  });
});

describe('lifecycle', () => {
  it('shares no id between two charts', () => {
    const [a, b] = [1, 2].map(() =>
      [...draw([session(1), session(2), session(5)]).el.querySelectorAll('[id]')].map(
        ({ id }) => id
      )
    );

    expect(a.length).toBeGreaterThan(3);
    expect(a.filter((id) => b.includes(id))).toEqual([]);
  });

  it('changes data and options in place', () => {
    const { el, chart } = draw([session('a')]);
    const svg = el.querySelector('svg');

    chart.update([session('b'), session('c')]);
    expect(labels(el)).toHaveLength(2);
    chart.setOptions({ showVolume: false, width: 600 });
    expect(svg?.getAttribute('width')).toBe('600');
    expect(el.querySelector('svg')).toBe(svg);
  });

  it('leaves nothing behind', () => {
    const { el, chart } = draw([session('a')], { responsive: true });
    el.querySelector<SVGElement>(CANDLE)?.focus();

    chart.destroy();
    chart.destroy();

    expect(el.childNodes).toHaveLength(0);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('is reachable through createChart', () => {
    expect(createChart('candlestick', mount(), { ...quiet, data: [] })).toBeInstanceOf(
      CandlestickChart
    );
  });
});

describe('edge data', () => {
  const prices = (
    open: number,
    high: number,
    low: number,
    close: number,
    x: number | Date = 1
  ) => ({
    x,
    open,
    high,
    low,
    close,
  });
  const cases: Array<[string, unknown[]]> = [
    ['an empty array', []],
    ['one session', [session('a')]],
    ['equal prices', [prices(5, 5, 5, 5), prices(5, 5, 5, 5, 2)]],
    ['zero', [prices(0, 0, 0, 0)]],
    ['negative prices', [prices(-37, -10, -40, -12)]],
    ['only missing prices', [prices(NaN, NaN, NaN, NaN), prices(NaN, 1, 1, 1, 2)]],
    ['Infinity', [prices(1, Infinity, 0, 1), prices(1, 2, 0, 1, 2)]],
    ['null entries', [null, undefined, session('a')]],
    ['null prices', [{ x: 'a', open: null, high: null, low: null, close: null }, session('b')]],
    ['invalid dates', [session(new Date(NaN)), session(new Date(2026, 0, 5))]],
    ['repeated dates', [session(on(7)), session(on(7)), session(on(8))]],
    ['mixed labels and numbers', [session('a'), session(4)]],
    ['prices too close for ticks', [prices(1e16, 1e16 + 2, 1e16, 1e16 + 2)]],
    ['the largest numbers', [prices(0, Number.MAX_VALUE, -Number.MAX_VALUE, 0)]],
    ['bad volumes', [NaN, Infinity, -1, 0].map((volume, x) => ({ ...session(x), volume }))],
  ];

  it.each(cases)('draws %s', (_name, data) => {
    const { el } = draw(data as CandlestickPoint[]);
    expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
    el.querySelector<SVGElement>(CANDLE)?.focus();
    expect(document.body.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('draws in a chart without room', () => {
    const { el } = draw([session('a', 1, 2, 3)], { width: 20, height: 10 });
    expect(markup(el)).not.toMatch(/NaN|(width|height)="-/);
  });

  it('draws 10,000 sessions, also a millisecond apart from a distant one', () => {
    const data = Array.from({ length: 10_000 }, (_, i) => session(i));
    expect(labels(draw(data).el).length).toBeLessThanOrEqual(80);

    const { el } = draw([session(new Date(0)), session(new Date(1)), session(on(7))]);
    expect(labels(el)).toHaveLength(3);
  });
});
