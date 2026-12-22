// @vitest-environment happy-dom
/**
 * TreemapChart: squarified layout, groups, labels that fit, keyboard and
 * edge-case data.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TreemapChart } from '../src/charts/TreemapChart';
import { createChart } from '../src/index';
import { textWidth } from '../src/utils/format';

import { markup, mount, press, resetDocument, texts } from './helpers/dom';

import type {
  BoundingBox,
  ChartEvent,
  TreemapChartOptions,
  TreemapGroup,
  TreemapItem,
} from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const TILE = '.cyber-chart__tile';

const items = (values: number[]): TreemapItem[] =>
  values.map((value, i) => ({ label: `item ${i}`, value }));

const groups: TreemapGroup[] = [
  { label: 'Small', children: [{ label: 'a', value: 10 }] },
  {
    label: 'Large',
    children: [
      { label: 'b', value: 20 },
      { label: 'c', value: 70 },
    ],
  },
];

function draw(data: Array<TreemapItem | TreemapGroup>, options: Partial<TreemapChartOptions> = {}) {
  const el = mount();
  const chart = new TreemapChart(el, { ...quiet, data, ...options });
  return { el, chart };
}

/** Box of a cut-corner shape: M left top H … L right … V bottom H left Z */
function boxOf(shape: Element): BoundingBox {
  const d = shape.getAttribute('d') ?? '';
  const [, x, y, right, bottom] = (
    /^M([\d.]+) ([\d.]+)H[\d.]+L([\d.]+) [\d.]+V([\d.]+)H/.exec(d) ?? []
  ).map(Number);
  return { x, y, width: right - x, height: bottom - y };
}

function overlap(a: BoundingBox, b: BoundingBox): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0.02 && h > 0.02 ? w * h : 0;
}

function inside(inner: BoundingBox, outer: BoundingBox): boolean {
  return (
    inner.x >= outer.x - 0.02 &&
    inner.y >= outer.y - 0.02 &&
    inner.x + inner.width <= outer.x + outer.width + 0.02 &&
    inner.y + inner.height <= outer.y + outer.height + 0.02
  );
}

const boxes = (el: Element, selector = TILE) => [...el.querySelectorAll(selector)].map(boxOf);
const labels = (el: Element) =>
  [...el.querySelectorAll(TILE)].map((tile) => tile.getAttribute('aria-label'));

beforeEach(() => {
  resetDocument();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('layout', () => {
  it('gives each tile an area in proportion to its value', () => {
    const { el } = draw(items([6, 6, 4, 3, 2, 2, 1]), {
      tileGap: 0,
      width: 620,
      height: 420,
    });

    // 600 by 400 pixels for a total of 24
    const areas = boxes(el).map(({ width, height }) => width * height);
    [6, 6, 4, 3, 2, 2, 1].forEach((value, i) => expect(areas[i] / 10_000).toBeCloseTo(value, 1));
  });

  it('keeps tiles close to squares', () => {
    // The example of the squarified treemap paper: 6 by 4 units
    const { el } = draw(items([6, 6, 4, 3, 2, 2, 1]), { tileGap: 0, width: 620, height: 420 });

    const ratios = boxes(el).map(({ width, height }) => Math.max(width / height, height / width));
    expect(Math.max(...ratios)).toBeLessThan(3);
    expect(ratios[0]).toBeCloseTo(1.5, 1);
  });

  it.each([
    ['equal', Array.from({ length: 37 }, () => 5)],
    ['skewed', Array.from({ length: 40 }, (_, i) => 2 ** (i / 3))],
    ['extreme', [1e9, 1, 1, 0.001]],
  ])('fills the plot without overlaps: %s values', (_name, values) => {
    const { el } = draw(items(values), {
      tileGap: 0,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    });

    const all = boxes(el);
    const plot = { x: 0, y: 0, width: 400, height: 300 };
    expect(all.reduce((sum, { width, height }) => sum + width * height, 0)).toBeCloseTo(
      120_000,
      -2
    );
    all.forEach((box, i) => {
      expect(inside(box, plot)).toBe(true);
      all.slice(i + 1).forEach((other) => expect(overlap(box, other)).toBe(0));
    });
  });

  it('leaves out zero, negative and missing values', () => {
    const { el } = draw(items([3, 0, -4, NaN, Infinity, 1]));

    expect(labels(el)).toEqual(['item 0: 3 (75%)', 'item 5: 1 (25%)']);
  });
});

describe('groups', () => {
  it('frame their tiles, largest group first', () => {
    const { el } = draw(groups);

    const frames = boxes(el, '.cyber-chart__group');
    const [c, b, a] = boxes(el);
    expect(labels(el)).toEqual(['Large, c: 70 (70%)', 'Large, b: 20 (20%)', 'Small, a: 10 (10%)']);
    expect(inside(c, frames[0]) && inside(b, frames[0]) && inside(a, frames[1])).toBe(true);
    expect(texts(el, '.cyber-chart__group-label')).toContain('Large');
  });

  it('keep their colour when their rank changes', () => {
    const paint = (el: Element, name: string) =>
      [...el.querySelectorAll<SVGElement>(TILE)]
        .find((tile) => tile.getAttribute('aria-label')?.startsWith(name))
        ?.style.getPropertyValue('fill');
    const { el, chart } = draw(groups);
    const before = [paint(el, 'Small'), paint(el, 'Large')];

    chart.update([{ label: 'Small', children: [{ label: 'a', value: 900 }] }, groups[1]]);

    expect(before[0]).not.toBe(before[1]);
    expect([paint(el, 'Small'), paint(el, 'Large')]).toEqual(before);
  });

  it('pass their colour to tiles without one and mix with lone tiles', () => {
    const { el } = draw([
      {
        label: 'G',
        theme: 'green',
        children: [
          { label: 'x', value: 2 },
          { label: 'y', value: 1, color: '#123456' },
        ],
      },
      { label: 'alone', value: 3, color: 'red; background: url(x)' },
    ]);

    const fill = (name: string) => {
      const tile = [...el.querySelectorAll<SVGElement>(TILE)].find((mark) =>
        mark.getAttribute('aria-label')?.startsWith(`${name}:`)
      );
      return tile?.style.getPropertyValue('fill') || tile?.getAttribute('fill');
    };
    expect(fill('G, x')).toContain('--cyber-green-500');
    expect(fill('G, y')).toBe('#123456');
    expect(fill('alone')).toContain('--color-accent');
  });

  it('without tiles take no space', () => {
    const { el } = draw([{ label: 'Empty', children: [] }, ...items([1])]);

    expect(el.querySelector('.cyber-chart__group')).toBeNull();
    expect(boxes(el)).toHaveLength(1);
  });
});

describe('labels', () => {
  it('fit inside their tile or are left out', () => {
    const { el } = draw(
      Array.from({ length: 60 }, (_, i) => ({ label: `a service name ${i}`, value: (i + 1) ** 2 })),
      { width: 900, height: 600 }
    );

    const tiles = boxes(el);
    const written = [...el.querySelectorAll('.cyber-chart__tile-label, .cyber-chart__tile-value')];
    expect(written.length).toBeGreaterThan(10);
    expect(el.querySelectorAll('.cyber-chart__tile-label').length).toBeLessThan(60);
    for (const text of written) {
      const size = Number(text.getAttribute('font-size'));
      const box = {
        x: Number(text.getAttribute('x')),
        y: Number(text.getAttribute('y')) - size / 2,
        width: textWidth(text.textContent, size),
        height: size,
      };
      expect(tiles.some((tile) => inside(box, tile))).toBe(true);
      expect(text.textContent).not.toContain('…');
    }
  });

  it('are removed when the browser measures them wider than their tile', () => {
    vi.spyOn(SVGTextElement.prototype, 'getComputedTextLength').mockImplementation(function (
      this: SVGTextElement
    ) {
      return this.textContent === 'item 0' ? 5000 : 1;
    });
    const { el } = draw(items([2, 1]));

    expect(texts(el, '.cyber-chart__tile-label')).toEqual(['item 1']);
    expect(el.querySelector('[data-room]')).toBeNull();
  });

  it('can be turned off, with or without the values', () => {
    expect(texts(draw(items([1]), { showLabels: false }).el, 'svg text')).toEqual([]);
    expect(texts(draw(items([1]), { showValues: false }).el, 'svg text')).toEqual(['item 0']);
  });
});

describe('interaction and accessibility', () => {
  it('walks the tiles from large to small and emits them', () => {
    const { el, chart } = draw(groups);
    const clicked: unknown[] = [];
    chart.on('segmentClick', (event: ChartEvent) => clicked.push(event.data));
    const tiles = el.querySelectorAll<SVGElement>(TILE);

    tiles[0].focus();
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Large, c');
    press(tiles[0], 'ArrowRight');
    expect(document.activeElement).toBe(tiles[1]);
    press(tiles[1], 'Enter');
    expect(clicked).toEqual([{ label: 'b', value: 20 }]);
  });

  it('lists the tiles with their group and share', () => {
    const { el } = draw(groups);

    expect(texts(el, 'thead th')).toEqual(['Label', 'Group', 'Value', 'Share']);
    expect(texts(el, 'tbody tr:first-child > *')).toEqual(['c', 'Large', '70', '70%']);
    expect(el.querySelector('desc')?.textContent).toBe(
      '3 tiles in 2 groups, total 100. Largest: c (70%).'
    );
    expect(texts(draw(items([1])).el, 'thead th')).toEqual(['Label', 'Value', 'Share']);
  });
});

describe('motion and contrast', () => {
  it('fades in unless the page asks for less motion', () => {
    const moving = () =>
      draw(groups, { animate: true }).el.querySelectorAll('svg [style*="transition"]').length;

    expect(moving()).toBeGreaterThan(0);
    document.documentElement.setAttribute('data-motion', 'reduce');
    expect(moving()).toBe(0);
  });

  it('drops the glow in high contrast', () => {
    const glowing = () => {
      const { el } = draw(groups);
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
      [...draw(groups).el.querySelectorAll('[id]')].map(({ id }) => id)
    );

    expect(a.length).toBeGreaterThan(2);
    expect(a.filter((id) => b.includes(id))).toEqual([]);
  });

  it('changes data and options in place', () => {
    const { el, chart } = draw(groups);
    const svg = el.querySelector('svg');

    chart.setOptions({ data: items([5]), theme: 'yellow', height: 500 });
    expect(el.querySelector<SVGElement>(TILE)?.style.getPropertyValue('fill')).toContain(
      '--cyber-yellow-500'
    );
    expect(chart.getTotal()).toBe(5);
    expect(el.querySelector('svg')).toBe(svg);
  });

  it('leaves nothing behind', () => {
    const { el, chart } = draw(groups, { responsive: true });
    el.querySelector<SVGElement>(TILE)?.focus();

    chart.destroy();
    chart.destroy();

    expect(el.childNodes).toHaveLength(0);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('is reachable through createChart', () => {
    expect(createChart('treemap', mount(), { ...quiet, data: groups })).toBeInstanceOf(
      TreemapChart
    );
  });
});

describe('edge data', () => {
  const cases: Array<[string, unknown[]]> = [
    ['an empty array', []],
    ['one tile', items([1])],
    ['all zero', items([0, 0])],
    [
      'only invalid values',
      [{ label: 'a', value: null }, { label: 'b' }, { label: 'c', value: '3' }],
    ],
    ['null entries', [null, undefined, { label: 'g', children: [null, { label: 'a', value: 1 }] }]],
    ['a group without a list', [{ label: 'g', children: null }]],
    ['no labels', [{ value: 3 }]],
    ['tiny next to huge', items([1e300, 1e-300])],
    ['the largest numbers', items([Number.MAX_VALUE, Number.MAX_VALUE])],
  ];

  it.each(cases)('draws %s', (_name, data) => {
    const { el } = draw(data as TreemapItem[]);
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });

  it('draws in a chart without room', () => {
    const { el } = draw(groups, { width: 10, height: 10 });
    expect(markup(el)).not.toMatch(/NaN|[hvHV]-/);
  });

  // The simulated DOM is slow on a busy machine
  it('draws 10,000 tiles', { timeout: 20_000 }, () => {
    const { el } = draw(items(Array.from({ length: 10_000 }, (_, i) => (i % 97) + 1)));

    expect(el.querySelectorAll(TILE)).toHaveLength(10_000);
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });
});
