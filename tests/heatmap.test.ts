// @vitest-environment happy-dom
/**
 * HeatmapChart: grid and calendar layout, colour scales, missing cells,
 * keyboard navigation in two dimensions and edge-case data.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HeatmapChart } from '../src/charts/HeatmapChart';
import { createChart } from '../src/index';
import { hexToRGB } from '../src/utils/colors';

import { markup, mount, numbers, press, resetDocument, texts } from './helpers/dom';

import type { ChartEvent, HeatmapCell, HeatmapChartOptions, HeatmapDay } from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const CELL = '.cyber-chart__cell';
/** Milliseconds allowed for 10,000 marks: the simulated DOM is slow on a busy machine */
const LARGE = 20_000;

/** Two rows by three columns, the middle of the first row missing */
const matrix: HeatmapCell[] = [
  { x: 'a', y: 'top', value: 0 },
  { x: 'b', y: 'top', value: null },
  { x: 'c', y: 'top', value: 10 },
  { x: 'a', y: 'bottom', value: 5 },
  { x: 'b', y: 'bottom', value: 2 },
  { x: 'c', y: 'bottom', value: 7 },
];

function day(month: number, date: number, value: number | null): HeatmapDay {
  return { date: new Date(2026, month, date), value };
}

/** The cell whose label is `label`, or starts with it and goes on with another word */
function cellOf(el: Element, label: string): SVGElement {
  const cell = [...el.querySelectorAll<SVGElement>(CELL)].find((rect) => {
    const name = rect.getAttribute('aria-label') ?? '';
    return name.startsWith(`${label}:`) || name.startsWith(`${label},`);
  });
  if (!cell) {
    throw new Error(`No cell labelled ${label}`);
  }
  return cell;
}

function fillOf(el: Element, label: string): string {
  return cellOf(el, label).getAttribute('fill') ?? '';
}

function brightness(hex: string): number {
  const { r, g, b } = hexToRGB(hex);
  return r + g + b;
}

function draw(data: HeatmapCell[] | HeatmapDay[], options: Partial<HeatmapChartOptions> = {}) {
  const el = mount();
  const chart = new HeatmapChart(el, { ...quiet, data, ...options });
  return { el, chart };
}

beforeEach(() => {
  resetDocument();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('matrix layout', () => {
  it('draws one mark per value, in rows and columns', () => {
    const { el } = draw(matrix);

    expect(el.querySelectorAll(CELL)).toHaveLength(5);
    const at = (label: string) => {
      const cell = cellOf(el, label);
      return [Number(cell.getAttribute('x')), Number(cell.getAttribute('y'))];
    };
    expect(at('top, a')[1]).toBe(at('top, c')[1]);
    expect(at('top, a')[0]).toBe(at('bottom, a')[0]);
    expect(at('bottom, a')[1]).toBeGreaterThan(at('top, a')[1]);
    expect(at('bottom, b')[0]).toBeGreaterThan(at('bottom, a')[0]);
  });

  it('sorts numbers and dates but keeps the order of names', () => {
    const { el } = draw([
      { x: 10, y: 'z', value: 1 },
      { x: 9, y: 'a', value: 2 },
      { x: 2, y: 'z', value: 3 },
    ]);

    expect(texts(el, '.cyber-chart__tick-label')).toEqual(['z', 'a', '2', '9', '10']);
  });

  it('lets the last entry for a cell win, a missing one included', () => {
    const { el } = draw([
      { x: 'a', y: 'r', value: 1 },
      { x: 'a', y: 'r', value: 9 },
      { x: 'b', y: 'r', value: 4 },
      { x: 'b', y: 'r', value: null },
    ]);

    expect([...el.querySelectorAll(CELL)].map((c) => c.getAttribute('aria-label'))).toEqual([
      'r, a: 9',
    ]);
  });

  it('thins column labels instead of overlapping them', () => {
    const { el } = draw(
      Array.from({ length: 60 }, (_, i) => ({ x: `column ${i}`, y: 'r', value: i }))
    );

    const labels = [...el.querySelectorAll('.cyber-chart__tick-label')].filter((t) =>
      t.textContent.startsWith('column')
    );
    expect(labels.length).toBeGreaterThan(1);
    const xs = labels.map((label) => Number(label.getAttribute('x')));
    // "column 59" at 11px is about 60 pixels wide
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThan(59));
  });
});

describe('missing cells', () => {
  it('are hatched, unlike a zero, and explained in the legend', () => {
    const { el } = draw(matrix);

    const missing = el.querySelector('.cyber-chart__missing');
    expect(missing?.getAttribute('fill')).toMatch(/^url\(#cyber-chart-\d+-missing\)$/);
    expect(missing?.getAttribute('d')?.match(/M/g)).toHaveLength(1);
    expect(fillOf(el, 'top, a')).toMatch(/^#/);
    expect(texts(el, '.cyber-chart__legend-text')).toEqual(['0', '10', 'No data']);
  });

  it('draw nothing extra when every cell has a value', () => {
    const { el } = draw(matrix.map((cell) => ({ ...cell, value: cell.value ?? 1 })));

    expect(el.querySelector('.cyber-chart__missing')).toBeNull();
    expect(texts(el, '.cyber-chart__legend-text')).toEqual(['0', '10']);
  });
});

describe('colour scales', () => {
  it('runs from dark to the theme colour', () => {
    const { el } = draw(matrix);

    expect(fillOf(el, 'top, c')).toBe('#00f0ff');
    const steps = ['top, a', 'bottom, b', 'bottom, a', 'bottom, c', 'top, c'];
    const levels = steps.map((label) => brightness(fillOf(el, label)));
    expect([...levels].sort((a, b) => a - b)).toEqual(levels);
    expect(new Set(levels).size).toBe(levels.length);
  });

  it('follows the page live where the browser can mix colours', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const { el } = draw(matrix, { showValues: true });

    const cell = cellOf(el, 'bottom, a');
    expect(cell.style.getPropertyValue('fill')).toMatch(
      /^color-mix\(in srgb, var\(--color-accent, #00f0ff\) 57%, var\(--color-bg-primary, #06061a\)\)$/
    );
    // The built-in colour stays underneath for renderers that know neither
    expect(cell.getAttribute('fill')).toMatch(/^#[0-9a-f]{6}$/);
    const value = el.querySelector<SVGElement>('.cyber-chart__cell-value');
    expect(value?.style.getPropertyValue('fill')).toContain('color(from color-mix(');
  });

  it('paints built-in colours when the browser cannot, instead of black', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    const { el } = draw(matrix, { showValues: true });

    expect(markup(el)).not.toContain('color-mix');
    expect(fillOf(el, 'top, c')).toBe('#00f0ff');
  });

  it('puts the midpoint of a diverging scale between two hues', () => {
    const { el } = draw(
      [-4, 0, 2, 4].map((value) => ({ x: value, y: 'r', value })),
      { scale: 'diverging' }
    );

    expect(fillOf(el, 'r, 4')).toBe('#00f0ff');
    expect(fillOf(el, 'r, -4')).toBe('#ff00aa');
    const neutral = hexToRGB(fillOf(el, 'r, 0'));
    expect(Math.max(...Object.values(neutral)) - Math.min(...Object.values(neutral))).toBeLessThan(
      25
    );
  });

  it('treats equal distances from the midpoint alike when the data is lopsided', () => {
    const { el } = draw(
      [
        { x: 'low', y: 'r', value: 90 },
        { x: 'high', y: 'r', value: 200 },
      ],
      { scale: 'diverging', midpoint: 100 }
    );

    expect(texts(el, '.cyber-chart__legend-text')).toEqual(['0', '200']);
    expect(brightness(fillOf(el, 'r, low'))).toBeLessThan(brightness(fillOf(el, 'r, high')) / 2);
  });

  it('never draws both sides of a diverging scale in one hue', () => {
    const pole = (options: Partial<HeatmapChartOptions>) => {
      const { el } = draw(
        [-1, 1].map((value) => ({ x: value, y: 'r', value })),
        { scale: 'diverging', ...options }
      );
      return [fillOf(el, 'r, -1'), fillOf(el, 'r, 1')];
    };
    expect(pole({ theme: 'magenta' })).toEqual(['#00f0ff', '#ff00aa']);
    // An accent of magenta would match the other side
    vi.stubGlobal('CSS', { supports: () => true });
    const { el } = draw([{ x: 1, y: 'r', value: 1 }], { scale: 'diverging' });
    expect(cellOf(el, 'r, 1').style.getPropertyValue('fill')).toContain('--cyber-cyan-500');
  });

  it('keeps the first step for the low end alone', () => {
    const { el } = draw(
      [0, 1, 50, 100].map((value) => ({ x: value, y: 'r', value })),
      { levels: 3 }
    );

    const fills = ['0', '1', '50', '100'].map((x) => fillOf(el, `r, ${x}`));
    expect(fills[0]).not.toBe(fills[1]);
    expect(fills[1]).toBe(fills[2]);
    expect(fills[2]).not.toBe(fills[3]);
    expect(el.querySelectorAll('.cyber-chart__legend-icon')).toHaveLength(3);
  });

  it('clamps values beyond min and max', () => {
    const { el } = draw(matrix, { min: 2, max: 5 });

    expect(fillOf(el, 'top, c')).toBe(fillOf(el, 'bottom, a'));
    expect(fillOf(el, 'top, a')).toBe(fillOf(el, 'bottom, b'));
  });
});

describe('value labels', () => {
  function ratio(a: string, b: string): number {
    const [light, dark] = [a, b]
      .map((hex) => {
        const { r, g, b: blue } = hexToRGB(hex);
        const [lr, lg, lb] = [r, g, blue].map((channel) => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
      })
      .sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  }

  it.each(['cyan', 'magenta', 'green', 'yellow'] as const)(
    'read at 4.5:1 or better on every step of the %s scale',
    (theme) => {
      const { el } = draw(
        Array.from({ length: 21 }, (_, i) => ({ x: i % 7, y: Math.floor(i / 7), value: i })),
        { theme, showValues: true }
      );

      const values = [...el.querySelectorAll('.cyber-chart__cell-value')];
      expect(values).toHaveLength(21);
      values.forEach((text) => {
        const fill = [...el.querySelectorAll(CELL)]
          .find((cell) => cell.getAttribute('aria-label')?.endsWith(`: ${text.textContent}`))
          ?.getAttribute('fill');
        expect(ratio(text.getAttribute('fill') ?? '', fill ?? '')).toBeGreaterThanOrEqual(4.5);
      });
    }
  );

  it('are left out when they do not fit the cells', () => {
    const { el } = draw(
      Array.from({ length: 40 }, (_, i) => ({ x: i, y: 'r', value: 123456 + i })),
      { showValues: true }
    );

    expect(el.querySelector('.cyber-chart__cell-value')).toBeNull();
  });
});

describe('calendar layout', () => {
  it('puts weeks in columns and weekdays in rows', () => {
    // 2026-02-01 is a Sunday
    const { el } = draw([day(1, 1, 1), day(1, 2, 2), day(1, 8, 3)]);

    const [sunday, monday, nextSunday] = ['Feb 1', 'Feb 2', 'Feb 8'].map((date) =>
      cellOf(el, date)
    );
    expect(sunday.getAttribute('x')).toBe(monday.getAttribute('x'));
    expect(Number(monday.getAttribute('y'))).toBeGreaterThan(Number(sunday.getAttribute('y')));
    expect(nextSunday.getAttribute('y')).toBe(sunday.getAttribute('y'));
    expect(Number(nextSunday.getAttribute('x'))).toBeGreaterThan(Number(sunday.getAttribute('x')));
  });

  it('starts the week on the chosen day', () => {
    const { el } = draw([day(1, 1, 1), day(1, 2, 2)], { weekStart: 1 });

    // Sunday ends its week, Monday opens the next one
    const [sunday, monday] = [cellOf(el, 'Feb 1'), cellOf(el, 'Feb 2')];
    expect(Number(monday.getAttribute('x'))).toBeGreaterThan(Number(sunday.getAttribute('x')));
    expect(Number(monday.getAttribute('y'))).toBeLessThan(Number(sunday.getAttribute('y')));
  });

  it('gives every day its own cell across daylight saving changes', () => {
    const { el } = draw(
      Array.from({ length: 365 }, (_, i) => ({ date: new Date(2026, 0, 1 + i, 23, 59), value: i }))
    );

    const places = [...el.querySelectorAll(CELL)].map(
      (cell) => `${cell.getAttribute('x')} ${cell.getAttribute('y')}`
    );
    expect(new Set(places).size).toBe(365);
    expect(el.querySelector('.cyber-chart__missing')).toBeNull();
  });

  it('hatches days inside the range only', () => {
    const { el } = draw([day(1, 3, 1), day(1, 6, 1)], {
      from: new Date(2026, 1, 3),
      to: new Date(2026, 1, 8),
    });

    const missing = el.querySelector('.cyber-chart__missing')?.getAttribute('d') ?? '';
    expect(missing.match(/M/g)).toHaveLength(4);
  });

  it('draws an empty calendar for a range without data', () => {
    const { el } = draw([], {
      layout: 'calendar',
      from: new Date(2026, 0, 1),
      to: new Date(2026, 0, 31),
    });

    expect(el.querySelector('.cyber-chart__missing')?.getAttribute('d')?.match(/M/g)).toHaveLength(
      31
    );
  });

  it('wraps into more bands on a narrow chart, inside the chart', () => {
    const year = Array.from({ length: 365 }, (_, i) => day(0, 1 + i, i));
    const rowsAt = (width: number) => {
      const { el } = draw(year, { width, height: 260 });
      const right = Math.max(
        ...numbers(el, CELL, 'x').map((x, i) => x + numbers(el, CELL, 'width')[i])
      );
      expect(right).toBeLessThanOrEqual(width);
      return new Set(numbers(el, CELL, 'y')).size;
    };

    expect(rowsAt(1200)).toBe(7);
    expect(rowsAt(340)).toBeGreaterThan(7);
  });

  it('names January by its year when the range spans several', () => {
    const { el } = draw(
      Array.from({ length: 500 }, (_, i) => day(0, 1 + i, 1)),
      { width: 1200 }
    );

    expect(texts(el, '.cyber-chart__tick-label')).toContain('2027');
  });
});

describe('interaction', () => {
  it('moves in two dimensions and skips missing cells', () => {
    const { el } = draw(matrix);
    const focused = () => document.activeElement?.getAttribute('aria-label');
    cellOf(el, 'top, a').focus();

    press(document.activeElement as Element, 'ArrowRight');
    expect(focused()).toBe('top, c: 10');
    press(document.activeElement as Element, 'ArrowDown');
    expect(focused()).toBe('bottom, c: 7');
    press(document.activeElement as Element, 'ArrowLeft');
    expect(focused()).toBe('bottom, b: 2');
    // The cell above is missing and there is nothing beyond it
    press(document.activeElement as Element, 'ArrowUp');
    expect(focused()).toBe('bottom, b: 2');
    expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    press(document.activeElement as Element, 'Home');
    expect(focused()).toBe('top, a: 0');
  });

  it('emits the cell and hands it to a tooltip formatter', () => {
    const formatter = vi.fn(() => 'custom');
    const { el, chart } = draw(matrix, { tooltip: { formatter } });
    const hovered: unknown[] = [];
    const clicked: unknown[] = [];
    chart.on('pointHover', (event: ChartEvent) => hovered.push(event.data));
    chart.on('pointClick', (event: ChartEvent) => clicked.push(event.data));

    const cell = cellOf(el, 'top, c');
    cell.focus();
    press(cell, 'Enter');

    expect(hovered).toEqual([{ point: matrix[2] }]);
    expect(clicked).toEqual([{ point: matrix[2] }]);
    expect(formatter).toHaveBeenCalledWith({ x: 'c', y: 10, label: 'top, c', meta: undefined });
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('custom');
  });

  it('marks the active cell with a reticle and clears it', () => {
    const { el } = draw(matrix);
    const reticle = el.querySelector('.cyber-chart__reticle');

    cellOf(el, 'top, a').focus();
    expect(reticle?.getAttribute('d')).toMatch(/^M/);
    cellOf(el, 'top, a').blur();
    expect(reticle?.getAttribute('d')).toBe('');
  });
});

describe('accessibility', () => {
  it('describes the data and lists it by row and column', () => {
    const { el } = draw(matrix, { yAxis: { label: 'Shelf' } });

    expect(el.querySelector('desc')?.textContent).toBe(
      '2 rows by 3 columns, 5 values, 1 missing. Lowest: 0 (top, a). Highest: 10 (top, c).'
    );
    expect(texts(el, 'thead th')).toEqual(['Shelf', 'a', 'b', 'c']);
    expect(texts(el, 'tbody tr:first-child > *')).toEqual(['top', '0', 'No data', '10']);
  });

  it('lists a calendar and a very wide matrix as rows', () => {
    const { el } = draw([day(1, 1, 4)]);
    expect(texts(el, 'thead th')).toEqual(['Date', 'Value']);
    expect(texts(el, 'tbody tr > *')).toEqual(['Feb 1, 2026', '4']);

    const wide = draw(Array.from({ length: 200 }, (_, i) => ({ x: i, y: 'r', value: i }))).el;
    expect(texts(wide, 'thead th')).toEqual(['Row', 'Column', 'Value']);
  });
});

describe('motion and contrast', () => {
  it('fades in unless the page asks for less motion', () => {
    const moving = () =>
      draw(matrix, { animate: true }).el.querySelectorAll('svg [style*="transition"]').length;

    expect(moving()).toBeGreaterThan(0);
    document.documentElement.setAttribute('data-motion', 'reduce');
    expect(moving()).toBe(0);
  });

  it('drops the glow in high contrast', () => {
    const glowing = () => {
      const { el } = draw(matrix);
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
    const [a, b] = [draw(matrix), draw(matrix)].map(({ el }) =>
      [...el.querySelectorAll('[id]')].map((node) => node.id)
    );

    expect(a.length).toBeGreaterThan(3);
    expect(a.filter((id) => b.includes(id))).toEqual([]);
  });

  it('changes data, layout and scale in place', () => {
    const { el, chart } = draw(matrix);
    const svg = el.querySelector('svg');

    chart.update([day(1, 1, 4)]);
    expect(cellOf(el, 'Feb 1, 2026')).toBeTruthy();
    chart.setOptions({ data: matrix, theme: 'green' });
    expect(fillOf(el, 'top, c')).toBe('#00ff88');
    expect(el.querySelector('svg')).toBe(svg);
  });

  it('leaves nothing behind', () => {
    const { el, chart } = draw(matrix, { responsive: true });
    cellOf(el, 'top, a').focus();
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull();

    chart.destroy();
    chart.destroy();

    expect(el.childNodes).toHaveLength(0);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('is reachable through createChart', () => {
    expect(createChart('heatmap', mount(), { ...quiet, data: matrix })).toBeInstanceOf(
      HeatmapChart
    );
  });
});

describe('edge data', () => {
  const same = matrix.map((cell) => ({ ...cell, value: 3 }));
  const cases: Array<[string, unknown[]]> = [
    ['an empty array', []],
    ['one cell', [{ x: 'a', y: 'r', value: 1 }]],
    ['equal values', same],
    ['all zero', matrix.map((cell) => ({ ...cell, value: 0 }))],
    ['negative values', matrix.map((cell) => ({ ...cell, value: -(cell.value ?? 0) }))],
    ['only missing values', matrix.map((cell) => ({ ...cell, value: null }))],
    [
      'NaN, Infinity and undefined',
      [NaN, Infinity, -Infinity, undefined, 4].map((value, i) => ({ x: i, y: 'r', value })),
    ],
    ['null entries', [null, undefined, matrix[0]]],
    [
      'invalid coordinates',
      [
        { x: new Date(NaN), y: 'r', value: 1 },
        { x: NaN, y: null, value: 1 },
      ],
    ],
    ['an invalid date', [{ date: new Date(NaN), value: 1 }, day(1, 1, 2)]],
    [
      'the largest numbers',
      [-Number.MAX_VALUE, Number.MAX_VALUE].map((value, x) => ({ x, y: 'r', value })),
    ],
    ['one day', [day(1, 1, 0)]],
  ];

  it.each(cases)('draws %s', (_name, data) => {
    for (const options of [{}, { scale: 'diverging' }, { levels: 5, showValues: true }] as const) {
      const { el } = draw(data as HeatmapCell[], options);
      expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('draws equal values as the high end and all zero as the low end', () => {
    expect(fillOf(draw(same).el, 'top, a')).toBe('#00f0ff');
    const zero = draw(matrix.map((cell) => ({ ...cell, value: 0 }))).el;
    expect(brightness(fillOf(zero, 'top, a'))).toBeLessThan(150);
  });

  it('draws nothing in a chart too small for its labels', () => {
    const { el } = draw(matrix, { width: 20, height: 10 });
    expect(markup(el)).not.toMatch(/NaN|(width|height)="-/);
  });

  it('draws 10,000 cells', { timeout: LARGE }, () => {
    const { el } = draw(
      Array.from({ length: 10_000 }, (_, i) => ({ x: i % 100, y: Math.floor(i / 100), value: i }))
    );

    expect(el.querySelectorAll(CELL)).toHaveLength(10_000);
  });

  it('draws one shape for 100 million missing cells', { timeout: LARGE }, () => {
    const { el } = draw(Array.from({ length: 10_000 }, (_, i) => ({ x: i, y: `r${i}`, value: i })));

    expect(el.querySelectorAll(CELL)).toHaveLength(10_000);
    const missing = el.querySelector('.cyber-chart__missing')?.getAttribute('d');
    expect(missing?.match(/M/g)).toHaveLength(1);
  });

  it('cuts a calendar that spans centuries instead of hanging', () => {
    const { el } = draw([{ date: new Date(1700, 0, 1), value: 1 }, day(0, 1, 2)]);

    expect(el.querySelectorAll(CELL)).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledOnce();
  });
});
