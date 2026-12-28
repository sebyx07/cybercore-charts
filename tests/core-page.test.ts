// @vitest-environment happy-dom
/**
 * What every chart owes the page around it: sizes that cannot be drawn, CSS
 * zoom, wide scripts, dialogs, the optional stylesheet, and work that nobody
 * would see.
 */

import { compile } from 'sass';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DonutChart } from '../src/charts/DonutChart';
import { GaugeChart } from '../src/charts/GaugeChart';
import { HeatmapChart } from '../src/charts/HeatmapChart';
import { GROWN, playEntry, SHRUNK } from '../src/charts/motion';
import { createChart, fitLabel, MAX_TABLE_ROWS } from '../src/index';
import { textWidth } from '../src/utils/format';
import { TooltipManager } from '../src/utils/TooltipManager';

import { markup, mount, press, resetDocument, texts } from './helpers/dom';

import type { ChartItem } from '../src/charts/BaseChart';
import type { ChartOptionsMap, ChartType } from '../src/index';
import type { CandlestickChartOptions, DonutSegment } from '../src/types';

const quiet = { animate: false } as const;
const segments: DonutSegment[] = Array.from({ length: 30 }, (_, i) => ({
  label: `S${i}`,
  value: 30 - i,
}));

/** Name and value of the data option of the charts tested here */
const DATA = {
  donut: ['data', segments],
  gauge: ['value', 40],
  sparkline: ['data', [1, 5, 2]],
  radar: ['data', [{ x: 'Speed', y: 3 }]],
  heatmap: ['data', [{ x: 'a', y: 'r', value: 1 }]],
  candlestick: ['data', [{ x: 1, open: 1, high: 3, low: 0, close: 2 }]],
  treemap: ['data', segments],
} as const;
const TYPES = Object.keys(DATA) as Array<keyof typeof DATA>;

const marks = (el: ParentNode) => [...el.querySelectorAll<SVGElement>('[data-item]')];
const hover = (mark: Element) =>
  mark.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 50 }));
const tooltip = () => document.querySelector<HTMLElement>('[role="tooltip"]');

beforeEach(resetDocument);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a size that cannot be drawn', () => {
  it.each([
    [Infinity, 200],
    [200, Infinity],
    [NaN, -5],
  ])('resize(%d, %d) keeps the size it cannot replace', (width, height) => {
    const el = mount();
    const chart = new DonutChart(el, { ...quiet, data: segments, width: 320, height: 240 });
    chart.resize(width, height);
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe(width === 200 ? '200' : '320');
    expect(svg.getAttribute('height')).toBe(height === 200 ? '200' : '240');
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });

  it('draws a finite number of ticks on a gauge', () => {
    const el = mount();
    new GaugeChart(el, { ...quiet, value: 4, tickCount: 5000 });
    // A thousand steps have a tick at both ends
    expect(el.querySelectorAll('.cyber-chart__tick')).toHaveLength(1001);
  });

  it('rounds no cell by less than nothing', () => {
    const el = mount();
    createChart('heatmap', el, { ...quiet, data: [{ x: 1, y: 1, value: 3 }], cellRadius: -4 });
    expect(marks(el)[0].getAttribute('rx')).toBe('0');
  });
});

describe('data that is not there yet', () => {
  it.each(TYPES)('draws an empty %s, and the data when it comes', (type) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const nothing of [undefined, null]) {
      const el = mount();
      const [key, data] = DATA[type];
      const chart = createChart(type, el, { ...quiet, [key]: nothing } as never);
      expect(el.querySelectorAll('svg')).toHaveLength(1);
      expect(markup(el)).not.toMatch(/NaN|undefined/);
      const empty = el.querySelectorAll('svg *').length;
      chart.setOptions({ [key]: data });
      if (type !== 'gauge') {
        expect(el.querySelectorAll('svg *').length).toBeGreaterThan(empty);
      }
      expect(() => chart.update(nothing as never)).not.toThrow();
    }
  });
});

describe('a page with CSS zoom', () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'currentCSSZoom');
  });

  it('has the tooltip next to its mark', () => {
    // Pixels of the tooltip are zoomed; those of the pointer are not
    Object.defineProperty(HTMLElement.prototype, 'currentCSSZoom', {
      value: 2,
      configurable: true,
    });
    const manager = new TooltipManager(mount());
    manager.show('text', 185, 110);
    const { left, top } = manager.getElement()!.style;
    expect([left, top]).toEqual(['100px', '50px']);
  });
});

describe('names in wide scripts', () => {
  it('are as wide as they are drawn', () => {
    expect(textWidth('東京', 10)).toBeCloseTo(20);
    expect(textWidth('データ', 10)).toBeCloseTo(30);
    expect(textWidth('서울', 10)).toBeCloseTo(20);
    expect(textWidth('🚀', 10)).toBeCloseTo(10);
    expect(textWidth('ab', 10)).toBe(12);
    // The accent has no width of its own
    expect(textWidth('e\u0301', 10)).toBe(6);
  });

  it('are cut where the room ends', () => {
    expect(fitLabel('東京都渋谷区', 60, 10)).toBe('東京都渋谷区');
    expect(fitLabel('東京都渋谷区', 40, 10)).toBe('東京都…');
    expect(fitLabel('東京都渋谷区', 10, 10)).toBe('…');
    expect(fitLabel('Shibuya', 24, 10)).toBe('Shi…');
  });

  it('may be numbers on a page without types', () => {
    const el = mount();
    const data = [2025, 2026].map((label) => ({ label: label as unknown as string, value: 1 }));
    new DonutChart(el, { ...quiet, data });
    createChart('treemap', mount(), { ...quiet, data });
    expect(texts(el, '.cyber-chart__label')).toEqual(['2025 (50%)', '2026 (50%)']);
    expect(fitLabel(20262027 as unknown as string, 24, 10)).toBe('202…');
  });

  it('do not overlap in a legend', () => {
    const el = mount();
    const data = ['東京都渋谷区', 'サーバー負荷'].map((label) => ({ label, value: 1 }));
    new DonutChart(el, { ...quiet, data, legend: { position: 'top', align: 'start' } });
    const [first, second] = [...el.querySelectorAll('.cyber-chart__legend-text')];
    // Six characters of 11 px, and " (50%)"
    const end = Number(first.getAttribute('x')) + 6 * 11 + 6 * 6.6;
    expect(Number(second.getAttribute('x')) - 20).toBeGreaterThanOrEqual(end);
  });
});

describe('texts and the room they have', () => {
  /** Estimated left and right end, and the centre line, of texts that are on the chart */
  function boxesOf(el: ParentNode, selector: string) {
    return [...el.querySelectorAll(selector)].map((text) => {
      const [x, y, size] = ['x', 'y', 'font-size'].map((name) => Number(text.getAttribute(name)));
      const shift = /translate\(([-\d.]+)/.exec(
        text.closest('[transform]')?.getAttribute('transform') ?? ''
      );
      const name = text.lastChild?.textContent ?? '';
      const width = textWidth(name, size);
      const anchor = text.getAttribute('text-anchor') as 'start' | 'middle' | 'end';
      const start = { start: 0, middle: width / 2, end: width }[anchor];
      const left = x + Number(shift?.[1] ?? 0) - start;
      return { name, left, right: left + width, y, size, anchor };
    });
  }

  /** Pairs of names that are written over each other */
  function touching(boxes: ReturnType<typeof boxesOf>): string[] {
    return boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) =>
            Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
            Math.abs(a.y - b.y) * 2 < a.size + b.size
        )
        .map((b) => `${a.name} / ${b.name}`)
    );
  }

  it('keeps the last time under a candlestick chart inside it', () => {
    for (let length = 20; length < 60; length++) {
      const el = mount();
      const data = Array.from({ length }, (_, i) => ({
        x: new Date(2026, 0, 5 + Math.floor(i / 7), 9 + (i % 7), 30),
        open: 1,
        high: 3,
        low: 0,
        close: 2,
      }));
      createChart('candlestick', el, { ...quiet, data, width: 815, locale: 'en-US' });
      const names = boxesOf(el, '.cyber-chart__tick-label[text-anchor="middle"]');
      expect(names.length).toBeGreaterThan(2);
      expect(Math.max(...names.map(({ right }) => right))).toBeLessThan(815.01);
      expect(touching(names)).toEqual([]);
    }
  });

  it('keeps names inside a candlestick chart in a font whose glyphs take whole pixels', () => {
    // Hinted, JetBrains Mono gives the 6.6 pixels of a glyph 7
    const wider = (width: number) => (width * 7) / 6.6;
    const candle = { open: 1, high: 3, low: 0, close: 2 };
    for (const width of [300, 480, 900]) {
      for (let length = 1; length <= 50; length++) {
        const el = mount();
        const price = '9'.repeat(length);
        const yAxis = { formatLabel: () => price };
        createChart('candlestick', el, { ...quiet, data: [{ ...candle, x: 1 }], width, yAxis });
        const [{ name, left, right }] = boxesOf(el, '.cyber-chart__tick-label[text-anchor="end"]');
        expect(right - wider(right - left), `${length} in ${width}`).toBeGreaterThanOrEqual(0);
        if (textWidth(price, 11) + 12 <= width / 3) {
          expect(name).toBe(price);
        }
      }
    }
    for (let length = 2; length < 12; length++) {
      const el = mount();
      const data = Array.from({ length }, (_, i) => ({ ...candle, x: new Date(2026, 0, 1, i) }));
      const padding = { left: 10, right: 0 };
      createChart('candlestick', el, { ...quiet, data, padding, yAxis: { showLabels: false } });
      for (const { left, right } of boxesOf(el, '.cyber-chart__tick-label')) {
        const beyond = (wider(right - left) - (right - left)) / 2;
        expect(left - beyond).toBeGreaterThanOrEqual(-0.01);
        expect(right + beyond).toBeLessThanOrEqual(400.01);
      }
    }
  });

  it('keeps names inside donuts and heatmaps in such a font too', () => {
    const inside = (el: ParentNode, selector: string, width: number) => {
      const names = boxesOf(el, selector);
      expect(names.length).toBeGreaterThan(0);
      for (const { name, left, right, anchor } of names) {
        const more = ((right - left) * (7 / 6.6 - 1)) / (anchor === 'middle' ? 2 : 1);
        expect(anchor === 'start' ? left : left - more, name).toBeGreaterThanOrEqual(-0.01);
        expect(anchor === 'end' ? right : right + more, name).toBeLessThanOrEqual(width + 0.01);
      }
      return names;
    };
    for (let length = 1; length <= 45; length++) {
      const label = 'M'.repeat(length);
      for (const width of [300, 480, 900]) {
        const donut = mount();
        const data = [1, 2, 3, 4].map((value) => ({ label, value }));
        new DonutChart(donut, { ...quiet, data, width });
        inside(donut, '.cyber-chart__label, .cyber-chart__legend-text', width);

        const map = mount();
        const cells = [1, 2, 3, 4].map((x) => ({ x: `${label}${x}`, y: label, value: x }));
        createChart('heatmap', map, { ...quiet, data: cells, width });
        const [row] = inside(map, '.cyber-chart__tick-label', width);
        if (textWidth(label, 11) <= width * 0.3) {
          expect(row.name).toBe(label);
        }
      }
    }
  });

  /** Names of the price axis for one session from `low` to `high` */
  function prices(low: number, high: number, options: Partial<CandlestickChartOptions> = {}) {
    const el = mount();
    const data = [{ x: 1, open: low, high, low, close: high }];
    createChart('candlestick', el, { ...quiet, data, ...options });
    return boxesOf(el, '.cyber-chart__tick-label[text-anchor="end"]').map(({ name, y }) => ({
      value: Number(name.replaceAll(',', '')),
      y,
    }));
  }

  it('gives a candlestick chart ticks at both ends of its price axis', () => {
    expect(prices(78.5, 125.5).map(({ value }) => value)).toEqual([70, 80, 90, 100, 110, 120, 130]);
    expect(prices(39.5, 63.8).map(({ value }) => value)).toEqual([35, 40, 45, 50, 55, 60, 65]);
  });

  it('gives no axis more ticks than it has room for, whatever its ends are', () => {
    for (const yAxis of [{}, { min: 0 }, { max: 1e6 }, { min: 63.7999999 }, { min: 0, max: 1e9 }]) {
      for (const height of [120, 200, 400]) {
        const names = prices(39.5, 63.8, { yAxis, height });
        expect(names.length).toBeLessThan(12);
        for (let i = 1; i < names.length; i++) {
          expect(Math.abs(names[i].y - names[i - 1].y)).toBeGreaterThan(9.9);
        }
      }
    }
    // Prices that differ by less than a chart can show
    expect(prices(100, 100 + 1e-12).length).toBeLessThan(12);
    const el = mount();
    const data = [{ x: 'a', y: 99 }];
    createChart('bar', el, { ...quiet, data, yAxis: { min: 98.99999 } });
    expect(el.querySelectorAll('.cyber-chart__tick-label').length).toBeLessThan(12);
  });

  it('moves the names of thin donut segments apart', () => {
    const shares = { Search: 44, Direct: 23, Social: 14, Email: 8, Referral: 4, Ads: 3, Partners: 2, Print: 1, Other: 1 }; // prettier-ignore
    const data = Object.entries(shares).map(([label, value]) => ({ label, value }));
    for (const sortSegments of [false, 'asc', 'desc'] as const) {
      const el = mount();
      const options = { ...quiet, data, sortSegments, width: 420, legend: { show: false } };
      new DonutChart(el, options);
      const names = boxesOf(el, '.cyber-chart__label');
      expect(names).toHaveLength(9);
      expect(touching(names)).toEqual([]);
    }
  });

  it('leaves out donut names that have no place beside the ring', () => {
    const el = mount();
    const data = Array.from({ length: 80 }, (_, i) => ({ label: `Node ${i}`, value: 1 }));
    new DonutChart(el, { ...quiet, data, legend: { show: false } });
    const names = boxesOf(el, '.cyber-chart__label');
    expect(names.length).toBeGreaterThan(20);
    expect(touching(names)).toEqual([]);
    for (const { y } of names) {
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(300);
    }
  });

  it('cuts the label of a gauge before it runs over the arc', () => {
    const el = mount();
    const label = 'Customer acquisition cost';
    new GaugeChart(el, { ...quiet, value: 40, label, width: 260, height: 260 });
    const [{ name, left, right }] = boxesOf(el, '.cyber-chart__label');
    expect(name).toMatch(/^Customer .*…$/);
    expect(el.querySelector('.cyber-chart__label title')!.textContent).toBe(label);
    // The arc is 20 wide around a radius of 95
    expect(left).toBeGreaterThan(130 - 85);
    expect(right).toBeLessThan(130 + 85);
  });

  const ZONES = [
    ['Nominal', 'Critical'],
    ['Nominal', 'Elevated', 'Critical'],
    ['Low', 'Below average', 'Average', 'Above average', 'High'],
    ['Cold start', 'Nominal', 'Elevated', 'Emergency shutdown'],
    ['A name that is longer than any gauge has room for', 'Hot'],
  ];
  const zones = (names: string[]) =>
    names.map((label, i) => ({ label, value: ((i + 1) / names.length) * 100 }));
  const temperature = {
    min: 200,
    max: 900,
    value: 612,
    label: 'Core 1',
    thickness: 16,
    formatValue: (value: number) => `${Math.round(value)} °C`,
    thresholds: [
      { value: 550, label: 'Nominal' },
      { value: 750, label: 'Elevated' },
      { value: 900, label: 'Critical' },
    ],
  };

  it('writes the name of a gauge zone whole or not at all, and over nothing else', () => {
    for (let width = 120; width <= 400; width += 20) {
      for (const names of ZONES) {
        for (const extra of [{}, { showTicks: false }, { label: 'North America' }, temperature]) {
          const el = mount();
          const size = { width: width + 40, height: width };
          new GaugeChart(el, { ...quiet, ...size, value: 40, thresholds: zones(names), ...extra });
          const texts = boxesOf(el, '.cyber-chart__static text, .cyber-chart__value-text');
          expect(touching(texts)).toEqual([]);
          expect(el.querySelectorAll('.cyber-chart__label')).toHaveLength('label' in extra ? 1 : 0);
          for (const { name, left, right, y } of boxesOf(el, '.cyber-chart__threshold-label')) {
            expect('thresholds' in extra ? ['Nominal', 'Elevated', 'Critical'] : names).toContain(
              name
            );
            expect(left).toBeGreaterThanOrEqual(0);
            expect(right).toBeLessThanOrEqual(width + 40);
            expect(y).toBeGreaterThan(5);
            expect(y).toBeLessThan(width - 5);
          }
        }
      }
    }
  });

  it('writes the names of gauge zones outside the arc where there is room, else inside', () => {
    const far = (size: object, options: object = temperature) => {
      const el = mount();
      const { width, height } = { width: 354, height: 260, ...size };
      new GaugeChart(el, { ...quiet, value: 40, width, height, ...options });
      return boxesOf(el, '.cyber-chart__threshold-label').map(({ left, right, y }) =>
        Math.round(Math.hypot((left + right) / 2 - width / 2, y - height / 2))
      );
    };
    // The arc is 16 wide around a radius of 95
    const outside = far({});
    expect(outside).toHaveLength(3);
    expect(Math.min(...outside)).toBeGreaterThan(95 + 8 + 5);
    // No room beside a square one, whose arc is 20 wide around a radius of 165
    const inside = far({ width: 400, height: 400 }, { thresholds: zones(ZONES[1]) });
    expect(inside).toHaveLength(3);
    // All of them on one side
    expect(Math.max(...inside)).toBeLessThan(165 - 10 - 5);
  });

  it('formats no value of a gauge but the one it shows', () => {
    // A page may know a text for its own values only
    const texts = new Map([[42, 'Fine']]);
    const formatValue = vi.fn((value: number) => texts.get(value)!.toUpperCase());
    const el = mount();
    const thresholds = [{ value: 60, label: 'Low' }, { value: 100, label: 'High' }]; // prettier-ignore
    new GaugeChart(el, { ...quiet, value: 42, thresholds, formatValue });
    expect(el.querySelector('.cyber-chart__value-text')!.textContent).toBe('FINE');
    expect(new Set(formatValue.mock.calls.flat())).toEqual(new Set([42]));
  });

  it('keeps the names of gauge zones clear of a value that grows', () => {
    const el = mount();
    const size = { width: 240, height: 240, max: 100_000 };
    const chart = new GaugeChart(el, { ...quiet, ...size, value: 1, thresholds: [
      { value: 30_000, label: 'Low' }, { value: 70_000, label: 'Mid' }, { value: 100_000, label: 'High' },
    ] }); // prettier-ignore
    chart.update(98_765);
    const texts = boxesOf(el, '.cyber-chart__static text, .cyber-chart__value-text');
    expect(texts.length).toBeGreaterThan(5);
    expect(touching(texts)).toEqual([]);
  });

  it('says the zones of a gauge in its description, whether they are drawn or not', () => {
    const el = mount();
    new GaugeChart(el, { ...quiet, ...temperature, width: 120, height: 120 });
    expect(el.querySelectorAll('.cyber-chart__threshold-label')).toHaveLength(0);
    expect(el.querySelector('desc')!.textContent).toBe(
      '612 °C (Elevated) on a scale from 200 to 900. ' +
        'Zones: Nominal to 550, Elevated to 750, Critical to 900.'
    );
  });
});

describe('the frame that browsers draw around a chart with the focus', () => {
  /** A chart, and whether the browser would show the focus on it */
  function framed(): { svg: SVGSVGElement; visible: (is: boolean) => void } {
    const el = mount();
    new DonutChart(el, { ...quiet, data: segments });
    const svg = el.querySelector('svg')!;
    let shown = false;
    const matches = svg.matches.bind(svg);
    vi.spyOn(svg, 'matches').mockImplementation((selector: string) =>
      selector === ':focus-visible' ? shown && document.activeElement === svg : matches(selector)
    );
    return { svg, visible: (is) => (shown = is) };
  }

  it('is not drawn for a click, and comes with the first key', () => {
    const { svg, visible } = framed();
    svg.focus();
    expect(svg.style.outline).toContain('none');
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', bubbles: true }));
    expect(svg.style.outline).toContain('none');
    visible(true);
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(svg.style.outline).toBe('');
  });

  it('stays for the keyboard, also after a click', () => {
    const { svg, visible } = framed();
    svg.focus();
    svg.blur();
    visible(true);
    svg.focus();
    expect(svg.style.outline).toBe('');
  });

  it('is left alone while a mark has the focus', () => {
    const { svg } = framed();
    svg.querySelector<SVGElement>('[data-item]')!.focus();
    expect(svg.style.outline).toBe('');
  });
});

describe('the keyboard', () => {
  it('hides the tooltip with Escape before a dialog around the chart closes', () => {
    const el = mount();
    new DonutChart(el, { ...quiet, data: segments });
    const [mark] = marks(el);
    const escape = () => {
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      mark.dispatchEvent(event);
      return event.defaultPrevented;
    };
    mark.focus();
    expect(tooltip()!.style.opacity).toBe('1');
    expect(escape()).toBe(true);
    expect(tooltip()!.style.opacity).toBe('0');
    // Nothing left to hide: the key belongs to the page
    expect(escape()).toBe(false);
  });

  it('leaves Escape to the page when there is no tooltip', () => {
    const el = mount();
    new DonutChart(el, { ...quiet, data: segments, tooltip: { enabled: false } });
    const [mark] = marks(el);
    mark.focus();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    mark.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('moves ten marks with Page Up and Page Down', () => {
    const el = mount();
    new DonutChart(el, { ...quiet, data: segments });
    const items = marks(el);
    const at = (key: string) => {
      press(document.activeElement!, key);
      return items.indexOf(document.activeElement as SVGElement);
    };
    items[0].focus();
    expect(['PageDown', 'PageDown', 'PageDown', 'PageUp'].map(at)).toEqual([10, 20, 29, 19]);
  });
});

describe('groups of options with numbers that are none', () => {
  const candles = [{ x: 1, open: 1, high: 3, low: 0, close: 2 }];
  const pairs = [{ x: 'a', y: 3 }, { x: 'b', y: 4 }]; // prettier-ignore
  const DATA: Array<[ChartType, unknown]> = [
    ['line', pairs],
    ['bar', pairs],
    ['scatter', [{ x: 1, y: 2 }]],
    ['radar', pairs],
    ['donut', [{ label: 'a', value: 1 }]],
    ['treemap', [{ label: 'a', value: 1 }]],
    ['heatmap', [{ x: 'a', y: 'r', value: 1 }]],
    ['candlestick', candles],
    ['sankey', [{ source: 'a', target: 'b', value: 1 }]],
    ['timeline', [{ label: 'a', items: [{ start: 0, end: 5 }] }]],
  ];
  // Math.max() of an empty list is -Infinity
  it.each(DATA)('%s: they have their defaults', (type, data) => {
    const draw = (options: object) => {
      const el = mount();
      createChart(type, el, { ...quiet, data, ...options } as never);
      return el.innerHTML.replace(/[\w-]+-\d+-(?=\w)/g, 'id-');
    };
    const standard = draw({});
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(draw({ padding: { top: value, left: value, right: value } })).toBe(standard);
      expect(draw({ yAxis: { max: value }, xAxis: { min: value } })).toBe(standard);
    }
  });
});

describe('texts among the options', () => {
  it('may read like a number that is none', () => {
    const el = mount();
    const data = [{ x: 'a', y: 'r', value: 1 }];
    createChart('heatmap', el, { ...quiet, data, xAxis: { label: 'Infinity' } });
    const headings = [...el.querySelectorAll('th[scope="col"]')].map((th) => th.textContent);
    expect(headings).toContain('Row / Infinity');
  });
});

describe('the focus after an update', () => {
  const candle = (x: number, close: number) => ({ x, open: 1, high: 9, low: 0, close });
  /** Data, and data with new values where the mark that had the focus moved one place on */
  const UPDATES: Array<[ChartType, before: unknown[], after: unknown[]]> = [
    ['donut', [{ label: 'a', value: 1 }, { label: 'b', value: 2 }], [{ label: 'new', value: 4 }, { label: 'a', value: 5 }, { label: 'b', value: 6 }]],
    ['treemap', [{ label: 'a', value: 1 }, { label: 'b', value: 2 }], [{ label: 'a', value: 9 }, { label: 'b', value: 3 }]],
    ['heatmap', [{ x: 'a', y: 'r', value: 1 }, { x: 'b', y: 'r', value: 2 }], [{ x: 'new', y: 'r', value: 4 }, { x: 'a', y: 'r', value: 5 }, { x: 'b', y: 'r', value: 6 }]],
    ['candlestick', [candle(1, 2), candle(2, 3)], [candle(0, 5), candle(1, 6), candle(2, 7)]],
    ['radar', [{ x: 'a', y: 1 }, { x: 'b', y: 2 }, { x: 'c', y: 2 }], [{ x: 'new', y: 4 }, { x: 'a', y: 5 }, { x: 'b', y: 6 }, { x: 'c', y: 2 }]],
  ]; // prettier-ignore

  it.each(UPDATES)('stays on the same mark of a %s chart', (type, before, after) => {
    const el = mount();
    const chart = createChart(type, el, { ...quiet, data: before } as never);
    const name = () => document.activeElement!.getAttribute('aria-label')!.split(':')[0];
    for (let i = 0; i < before.length; i++) {
      chart.update(before as never);
      marks(el)[i].focus();
      const focused = name();
      chart.update(after as never);
      expect(name()).toBe(focused);
    }
  });

  it('tells two segments of one name apart by their values', () => {
    const el = mount();
    const data = [{ label: 'a', value: 3 }, { label: 'a', value: 5 }]; // prettier-ignore
    const chart = new DonutChart(el, { ...quiet, data });
    marks(el)[0].focus();
    const focused = document.activeElement!.getAttribute('aria-label');
    chart.setOptions({ sortSegments: 'desc' });
    expect(document.activeElement).toBe(marks(el)[1]);
    expect(document.activeElement!.getAttribute('aria-label')).toBe(focused);
  });

  it('stays in its place when two cells or segments of one name swap their values', () => {
    const cells = (...values: number[]) =>
      values.map((value, i) => ({ x: `h${i}`, y: 'r', value, label: 'Load' }));
    const days = (...values: number[]) =>
      values.map((value, i) => ({ date: new Date(2026, 0, 6 + i), value, label: 'Load' }));
    const parts = (...values: number[]) => values.map((value) => ({ label: 'Load', value }));
    for (const [type, data] of [
      ['heatmap', cells],
      ['heatmap', days],
      ['donut', parts],
    ] as const) {
      const el = mount();
      const chart = createChart(type, el, { ...quiet, data: data(1, 2) });
      // By number: a heatmap draws its brightest cells first
      const first = () => el.querySelector<SVGElement>('[data-item="0"]')!;
      first().focus();
      chart.update(data(2, 1) as never);
      expect(document.activeElement).toBe(first());
    }
  });

  it('goes by the label where a chart gives its marks no key, and else by the place', () => {
    class Unkeyed extends HeatmapChart {
      protected override addItem(item: ChartItem) {
        super.addItem({ ...item, key: undefined });
      }
    }
    const row = (...names: string[]) => names.map((x, value) => ({ x, y: 'r', value: value % 2 }));
    const el = mount();
    const chart = new Unkeyed(el, { ...quiet, data: row('a', 'b') });
    const label = () => document.activeElement!.getAttribute('aria-label');
    marks(el)[1].focus();
    const focused = label();
    chart.update(row('p', 'q', 'a', 'b'));
    expect(document.activeElement).toBe(marks(el)[3]);
    expect(label()).toBe(focused);
    chart.update(row('v', 'w', 'x', 'y'));
    expect(document.activeElement).toBe(marks(el)[3]);
  });
});

describe('the table of a stacked line chart', () => {
  it('has a cell under every heading, also in a row without a place on the axis', () => {
    const el = mount();
    const data = [1, NaN, 2].map((x) => ({ x, y: 3 }));
    createChart('line', el, { ...quiet, data, stacked: true });
    const cells = [...el.querySelectorAll('tr')].map((row) => row.children.length);
    expect(cells).toEqual([3, 3, 3, 3]);
  });
});

describe('a chart that takes keys', () => {
  it('is a group, whether it has marks or not', () => {
    class Held extends DonutChart {
      protected override takesKeys() {
        return true;
      }
    }
    const el = mount();
    new Held(el, { ...quiet, data: [] });
    expect(el.querySelector('svg')!.getAttribute('role')).toBe('group');
    const plain = mount();
    new DonutChart(plain, { ...quiet, data: [] });
    expect(plain.querySelector('svg')!.getAttribute('role')).toBe('img');
  });
});

describe('the entry animation', () => {
  it('puts its start look on at once: a browser that has measured text knows the final one', () => {
    let run = () => {};
    const element = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    playEntry(element, SHRUNK, GROWN, { duration: 300, easing: 'linear' }, 40, (callback) => {
      run = callback;
    });
    const { style } = element;
    expect(style.opacity).toBe('0');
    expect(style.transitionProperty).toBe('none');
    run();
    expect(style.opacity).toBe('1');
    expect(style.transitionProperty).toBe('opacity, transform');
    expect(style.transition).toContain('300ms');
    expect(style.transitionDelay).toBe('40ms');
  });
});

describe('a donut segment under the pointer', () => {
  it('grows at once, not at the pace and the turn of its entry animation', () => {
    const el = mount();
    new DonutChart(el, { data: segments, animation: { duration: 4000, stagger: 100 } });
    const last = marks(el).at(-1)!;
    expect(last.style.transition).toContain('4000ms');
    hover(last);
    expect(last.style.transform).toBe('scale(1.05)');
    expect(last.style.transition).toBe('transform 200ms');
  });

  it('stays large when the entry animation starts under it', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    const el = mount();
    const chart = new DonutChart(el, { data: segments });
    const scales = () => {
      frames.splice(0).forEach((run) => run(0));
      return marks(el).slice(0, 2).map(({ style }) => style.transform); // prettier-ignore
    };
    hover(marks(el)[0]);
    expect(scales()).toEqual(['scale(1.05)', 'scale(1)']);
    // New data plays it again, under a pointer that rests
    chart.update(segments.map(({ label, value }) => ({ label, value: value + 1 })));
    expect(scales()).toEqual(['scale(1.05)', 'scale(1)']);
    marks(el)[0].closest('svg')!.dispatchEvent(new MouseEvent('mouseleave'));
    expect(scales()).toEqual(['scale(1)', 'scale(1)']);
  });

  it('does not move without animations', () => {
    const el = mount();
    new DonutChart(el, { ...quiet, data: segments });
    hover(marks(el)[0]);
    expect(marks(el)[0].style.transition).toBe('');
  });
});

describe('a gauge that counts', () => {
  it('ends at once when the page asks for less motion', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const el = mount();
    const chart = new GaugeChart(el, { value: 80, animation: { duration: 1000 } });
    const frame = (now: number) => frames.splice(0).forEach((run) => run(now));
    frame(100);
    expect(chart.getValue()).toBeLessThan(80);
    el.setAttribute('data-motion', 'reduce');
    frame(120);
    expect(chart.getValue()).toBe(80);
    expect(frames).toHaveLength(0);
  });
});

describe('a responsive gauge', () => {
  it('waits for the next frame with a size that changes its container', () => {
    let resize = (_width: number, _height: number): void => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: unknown[]) => void) {
          resize = (width, height) => callback([{ contentRect: { width, height } }]);
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const el = mount();
    const chart = new GaugeChart(el, { ...quiet, value: 4, responsive: true });
    const svg = el.querySelector('svg')!;
    const width = () => svg.getAttribute('width');
    resize(250, 250);
    // The container has a height of its own: nothing to wait for
    expect(width()).toBe('250');
    const height = () => parseFloat(svg.style.height || svg.getAttribute('height')!);
    Object.defineProperty(el, 'clientHeight', { get: height });
    resize(200, 250);
    // In the callback the browser would report a "ResizeObserver loop" error to the page
    expect(width()).toBe('250');
    frames.splice(0).forEach((run) => run(0));
    expect(width()).toBe('200');
    // Only the last one of several sizes counts
    resize(150, 250);
    resize(200, 250);
    frames.splice(0).forEach((run) => run(0));
    expect(width()).toBe('200');
    // A size that the page sets counts more than one that waits
    resize(150, 250);
    chart.setOptions({ responsive: false, width: 400, height: 300 });
    frames.splice(0).forEach((run) => run(0));
    expect([width(), svg.getAttribute('height')]).toEqual(['400', '300']);
    chart.setOptions({ responsive: true });
    resize(150, 250);
    chart.resize(320, 240);
    frames.splice(0).forEach((run) => run(0));
    expect([width(), svg.getAttribute('height')]).toEqual(['320', '240']);
    // Other options leave it waiting
    resize(150, 250);
    chart.setOptions({ label: 'Load' });
    frames.splice(0).forEach((run) => run(0));
    expect(width()).toBe('150');
    resize(130, 250);
    chart.destroy();
    expect(() => frames.splice(0).forEach((run) => run(0))).not.toThrow();
  });
});

describe('the optional stylesheet', () => {
  const { css } = compile('src/styles/cyber-charts.scss');
  const rules = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selectors]) => selectors.includes(selector))
      .map(([, , declarations]) => declarations)
      .join();

  const series = [{ x: 'a', y: 3 }];
  /** Data of every chart type whose marks take a click. A new type does not compile until it is here */
  const CLICKED: {
    [K in Exclude<ChartType, 'gauge' | 'sparkline'>]: ChartOptionsMap[K]['data'];
  } = {
    line: series,
    bar: series,
    radar: series,
    scatter: [{ x: 1, y: 2 }],
    donut: segments,
    treemap: segments,
    heatmap: [{ x: 'a', y: 'r', value: 1 }],
    candlestick: [{ x: 1, open: 1, high: 3, low: 0, close: 2 }],
    sankey: [{ source: 'a', target: 'b', value: 1 }],
    timeline: [{ label: 'a', items: [{ start: 0, end: 5 }, { start: 7 }] }],
  };

  it.each(Object.entries(CLICKED))('shows a hand over every mark of a %s chart', (type, data) => {
    const el = mount();
    createChart(type as ChartType, el, { ...quiet, data } as never);
    const items = marks(el);
    expect(items.length).toBeGreaterThan(0);
    const pointer = [...css.matchAll(/([^{}]+)\{[^{}]*cursor: pointer[^{}]*\}/g)]
      .map(([, selectors]) => selectors.trim())
      .join();
    for (const mark of items) {
      expect(mark.matches(pointer), mark.getAttribute('class')!).toBe(true);
    }
  });

  it('leaves the area of a sparkline as strong as areaOpacity', () => {
    expect(rules('.cyber-sparkline__area')).not.toContain('opacity');
  });

  it('leaves the dot of a gauge at the end of its arc while the value moves', () => {
    expect(rules('.cyber-chart__indicator')).not.toContain('transition');
  });
});

describe('work that nobody would see', () => {
  const many = MAX_TABLE_ROWS * 4;

  it.each([
    [
      'candlestick',
      {
        data: Array.from({ length: many }, (_, x) => ({ x, open: 1, high: 3, low: 0, close: 2 })),
        maxPoints: 5,
      },
      5,
    ],
    ['heatmap', { data: Array.from({ length: many }, (_, x) => ({ x, y: 1, value: x })) }, 1],
    ['treemap', { data: Array.from({ length: many }, (_, i) => ({ label: `${i}`, value: 1 })) }, 1],
  ] as const)('%s formats the rows of the hidden table that are shown', (type, options, fields) => {
    const el = mount();
    const formatValue = vi.fn((value: number) => String(value));
    createChart(type, el, { ...quiet, ...options, formatValue });
    expect(el.querySelectorAll('tbody tr')).toHaveLength(MAX_TABLE_ROWS);
    expect(texts(el, 'caption')[0]).toContain(`first ${MAX_TABLE_ROWS} of ${many} rows`);
    // Once per mark, once per cell of a row, and a few in the description, the axis and the legend
    const drawn = type === 'candlestick' ? 5 * 4 : many;
    expect(formatValue.mock.calls.length).toBeLessThan(drawn + MAX_TABLE_ROWS * fields + 50);
  });

  it('asks for the contrast setting once per chart, not per tile', () => {
    const queries = vi.fn((media: string) => ({ matches: false, media }));
    vi.stubGlobal('matchMedia', queries);
    const data = segments.map(({ label, value }) => ({ label, value }));
    createChart('treemap', mount(), { ...quiet, data });
    const few = queries.mock.calls.length;
    createChart('treemap', mount(), { ...quiet, data: [...data, ...data] });
    expect(queries.mock.calls.length).toBe(few * 2);
  });
});
