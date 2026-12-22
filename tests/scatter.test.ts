// @vitest-environment happy-dom
/**
 * Scatter chart: marker geometry, axes, trend lines, dense data, data edge
 * cases, keyboard and accessibility.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { markerPath, seriesMarker } from '../src/charts/markers';
import { ScatterChart } from '../src/charts/ScatterChart';
import { tickLabels, ticksWithin, timeTicks } from '../src/charts/ticks';
import { createChart } from '../src/index';

import { markup, mount, press, resetDocument, texts } from './helpers/dom';

import type { MarkerShape, ScatterChartOptions, ScatterPoint, ScatterSeries } from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const points = [
  { x: 10, y: 5 },
  { x: 40, y: 30 },
  { x: 25, y: 18 },
];

beforeEach(() => {
  resetDocument();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function draw(options: ScatterChartOptions, width = 400, height = 300) {
  const el = mount(width, height);
  const chart = new ScatterChart(el, { ...quiet, width, height, ...options });
  return { el, chart };
}

const markers = (el: Element) => [...el.querySelectorAll<SVGElement>('.cyber-chart__marker')];

/** Centre and radius of a circle marker, in plot coordinates */
function circle(marker: Element): { x: number; y: number; r: number } {
  const [, left, y, r] = /^M(-?[\d.]+) (-?[\d.]+)a([\d.]+)/.exec(marker.getAttribute('d')!)!;
  return { x: Number(left) + Number(r), y: Number(y), r: Number(r) };
}

const byLabel = (el: Element, text: string) =>
  markers(el).find((marker) => marker.getAttribute('aria-label')!.includes(text))!;

describe('markers', () => {
  it('scales the area, not the radius, by size', () => {
    const { el } = draw({
      data: [
        { x: 1, y: 1, size: 100, label: 'full' },
        { x: 2, y: 2, size: 25, label: 'quarter' },
        { x: 3, y: 3, label: 'none' },
      ],
      maxRadius: 20,
      pointRadius: 6,
    });
    expect(circle(byLabel(el, 'full')).r).toBeCloseTo(20);
    expect(circle(byLabel(el, 'quarter')).r).toBeCloseTo(10);
    expect(circle(byLabel(el, 'none')).r).toBeCloseTo(6);
  });

  it('keeps zero and negative sizes findable', () => {
    const { el } = draw({
      data: [
        { x: 1, y: 1, size: 50 },
        { x: 2, y: 2, size: 0, label: 'zero' },
        { x: 3, y: 3, size: -5, label: 'negative' },
      ],
    });
    expect(circle(byLabel(el, 'zero')).r).toBe(2);
    expect(circle(byLabel(el, 'negative')).r).toBe(2);
  });

  it('gives every shape the same area at the same radius', () => {
    const shapes: MarkerShape[] = [
      'diamond',
      'triangle',
      'square',
      'cross',
      'triangleDown',
      'star',
    ];
    for (const shape of shapes) {
      const corners = [...markerPath(shape, 50, 50, 10).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(
        (match) => [Number(match[1]), Number(match[2])]
      );
      const area = Math.abs(
        corners.reduce((sum, [x, y], i) => {
          const [nextX, nextY] = corners[(i + 1) % corners.length];
          return sum + (x * nextY - nextX * y) / 2;
        }, 0)
      );
      expect(area / (Math.PI * 100), shape).toBeCloseTo(1, 2);
    }
  });

  it('never repeats a shape and hue pair in the first 42 series', () => {
    const pairs = Array.from({ length: 42 }, (_, i) => `${seriesMarker(i)}/${i % 6}`);
    expect(new Set(pairs).size).toBe(42);
  });

  it('uses the shape and colour the series or the point asks for', () => {
    const data: ScatterSeries[] = [
      { id: 'a', name: 'A', marker: 'square', data: [{ x: 1, y: 1, color: '#123456' }] },
      { id: 'b', name: 'B', data: [{ x: 2, y: 2 }] },
    ];
    const { el } = draw({ data });
    const [a, b] = markers(el);
    expect(a.getAttribute('d')).not.toContain('a');
    expect(a.getAttribute('fill')).toBe('#123456');
    expect(b.style.getPropertyValue('fill')).toContain('--cyber-magenta-500');
  });

  it('draws large markers first, so small ones stay reachable on top', () => {
    const { el } = draw({
      data: [
        { x: 1, y: 1, size: 1 },
        { x: 1, y: 1, size: 100 },
        { x: 2, y: 3, size: 30 },
      ],
    });
    const radii = markers(el).map((marker) => circle(marker).r);
    expect(radii).toEqual([...radii].sort((a, b) => b - a));
  });
});

describe('axes', () => {
  it('keeps whole markers inside the plot', () => {
    const { el } = draw({
      data: points.map((point) => ({ ...point, size: 10 })),
      maxRadius: 25,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    for (const { x, y, r } of markers(el).map(circle)) {
      expect(x - r).toBeGreaterThanOrEqual(0);
      expect(x + r).toBeLessThanOrEqual(400);
      expect(y - r).toBeGreaterThanOrEqual(0);
      expect(y + r).toBeLessThanOrEqual(300);
    }
  });

  it('uses configured bounds exactly and leaves out what lies beyond them', () => {
    const { el } = draw({ data: points, xAxis: { min: 10, max: 30 }, yAxis: { min: 0, max: 20 } });
    const placed = markers(el).map(circle);
    // 400 - 50 - 20 wide, 300 - 20 - 40 high
    expect(placed.map(({ x }) => x)).toEqual([0, 247.5]);
    expect(placed.map(({ y }) => y)).toEqual([180, 24]);
  });

  it('writes the axis titles and uses them in labels and the table', () => {
    const { el } = draw({
      data: [{ x: 12, y: 0.004, size: 3 }],
      xAxis: { label: 'Latency' },
      yAxis: { label: 'Loss' },
      sizeLabel: 'Nodes',
    });
    expect(texts(el, '.cyber-chart__axis-label')).toEqual(['Loss', 'Latency']);
    expect(markers(el)[0].getAttribute('aria-label')).toBe('Latency 12, Loss 0.004, Nodes 3');
    expect(texts(el, 'th[scope="col"]')).toEqual(['Point', 'Latency', 'Loss', 'Nodes']);
  });

  it('puts dates on a calendar axis', () => {
    const { el } = draw({
      data: [0, 40, 95, 150].map((day) => ({ x: new Date(2026, 0, 5 + day), y: day })),
    });
    const labels = texts(el, '.cyber-chart__x-axis .cyber-chart__tick-label');
    // The axis starts a little before the first point, on January 5
    expect(labels).toEqual(['Jan 2026', 'Feb', 'Mar', 'Apr', 'May', 'Jun']);
    expect(markers(el)[0].getAttribute('aria-label')).toBe('x Jan 5, 2026, y 0');
  });

  it('tells apart points of the same day by their time', () => {
    const { el } = draw({ data: [9, 14].map((h) => ({ x: new Date(2026, 0, 5, h, 30), y: h })) });
    expect(markers(el)[0].getAttribute('aria-label')).toMatch(/Jan 5, 2026, 9:30\sAM/);
  });

  it('does not read all the data again for another colour', () => {
    let reads = 0;
    const point = {
      get x() {
        reads++;
        return 1;
      },
      y: 1,
    };
    const { chart } = draw({ data: [point, { x: 2, y: 2 }], dataTable: false, keyboard: false });
    reads = 0;
    chart.setOptions({ theme: 'green' });
    expect(reads).toBe(0);
  });

  it('writes its dates in a language that is set later', () => {
    const data = [5, 25].map((day) => ({ x: new Date(2026, 2, day), y: 1 }));
    const { el, chart } = draw({ locale: 'en-US', data });
    chart.setOptions({ locale: 'de-DE' });
    expect(markers(el)[0].getAttribute('aria-label')).toBe('x 05.03.2026, y 1');
    expect(el.querySelector('desc')!.textContent).toContain('05.03.2026');
  });

  it('has no tick labels that touch', () => {
    for (const width of [220, 300, 390, 900]) {
      for (const scale of [1, 1e4, 1e7, 1e-6]) {
        const { el } = draw({ data: points.map(({ x, y }) => ({ x: x * scale, y })) }, width);
        const ends = [...el.querySelectorAll('.cyber-chart__x-axis .cyber-chart__tick-label')].map(
          (label) => {
            const half = (label.lastChild!.textContent!.length * 11 * 0.6) / 2;
            return [Number(label.getAttribute('x')) - half, Number(label.getAttribute('x')) + half];
          }
        );
        ends.slice(1).forEach(([left], i) => expect(left).toBeGreaterThan(ends[i][1]));
      }
    }
  });
});

describe('ticks', () => {
  it('stay inside the domain, whatever its magnitude', () => {
    expect(ticksWithin(3.2, 97, 5)).toEqual([20, 40, 60, 80]);
    expect(ticksWithin(-5, 5, 5)).toEqual([-4, -2, 0, 2, 4]);
    expect(ticksWithin(0, 1e-11, 5)).toEqual([0, 2e-12, 4e-12, 6e-12, 8e-12, 1e-11]);
    // A step below the precision of the values must not loop for ever
    expect(ticksWithin(1e16, 1e16 + 4, 5).length).toBeLessThan(8);
    expect(ticksWithin(5, 5, 5)).toEqual([]);
    expect(ticksWithin(-1.7e308, 1.7e308, 5)).toEqual([]);
  });

  it('are labelled with the decimals they need, shortened when they do not fit', () => {
    expect(tickLabels([0.001, 0.002], 60, 'en-US')).toEqual(['0.001', '0.002']);
    expect(tickLabels([0, 500_000, 1_000_000], 38, 'en-US')).toEqual(['0', '500K', '1M']);
    expect(tickLabels([2e-12, 4e-12], 38, 'en-US')).toEqual(['2E-12', '4E-12']);
    // Compact notation would read "1.7B" twice
    const close = tickLabels([1_700_000_000, 1_700_000_010], 38, 'en-US');
    expect(new Set(close).size).toBe(2);
  });

  it('fall on calendar units', () => {
    const at = (...args: [number, number, number?, number?, number?]) =>
      new Date(...args).getTime();
    const text = (from: number, to: number) =>
      timeTicks(from, to, 5, 'en-US').map((tick) => tick.text.replace(/\s/g, ' '));
    expect(text(at(2026, 0, 1), at(2026, 0, 6))).toEqual([
      'Jan 1',
      'Jan 2',
      'Jan 3',
      'Jan 4',
      'Jan 5',
      'Jan 6',
    ]);
    expect(text(at(2026, 0, 5, 20), at(2026, 0, 6, 1))).toEqual([
      '08:00 PM',
      '09:00 PM',
      '10:00 PM',
      '11:00 PM',
      'Jan 6',
      '01:00 AM',
    ]);
    expect(text(at(2025, 9, 15), at(2026, 2, 15))).toEqual([
      'Nov 2025',
      'Dec',
      'Jan 2026',
      'Feb',
      'Mar',
    ]);
    expect(text(at(2001, 5), at(2026, 5))).toEqual(['2005', '2010', '2015', '2020', '2025']);
    expect(text(at(2026, 0, 1), at(2026, 0, 1) + 40)).toEqual(
      ['.000', '.010', '.020', '.030', '.040'].map((fraction) => `00:00${fraction}`)
    );
    expect(timeTicks(-1e300, 1e300, 5)).toEqual([]);
  });
});

describe('trend line', () => {
  const line = (el: Element) => {
    const d = el.querySelector('.cyber-chart__trend-line')?.getAttribute('d');
    return d?.match(/-?[\d.]+/g)?.map(Number);
  };

  it('is off by default, and fits the points with least squares', () => {
    const data = [0, 1, 2, 3].map((x) => ({ x, y: 2 * x + 1 }));
    const { el, chart } = draw({ data });
    expect(line(el)).toBeUndefined();
    chart.setOptions({ showTrendLine: true });
    const [first, last] = [circle(markers(el)[0]), circle(markers(el)[3])];
    const [x1, y1, x2, y2] = line(el)!;
    expect([x1, y1, x2, y2].map(Math.round)).toEqual(
      [first.x, first.y, last.x, last.y].map(Math.round)
    );
    expect(el.querySelector('desc')!.textContent).toContain('Series 1: rising trend, R² 1.');
  });

  it('keeps its slope for dates, whose values are large', () => {
    const { el } = draw({
      data: [0, 1, 2, 3].map((day) => ({ x: new Date(2026, 0, 1 + day), y: 10 - day })),
      showTrendLine: true,
    });
    expect(el.querySelector('desc')!.textContent).toContain('falling trend, R² 1.');
  });

  it('needs two distinct x values', () => {
    const { el } = draw({
      data: [
        { x: 3, y: 1 },
        { x: 3, y: 9 },
      ],
      showTrendLine: true,
    });
    expect(line(el)).toBeUndefined();
  });

  it('stays inside configured bounds', () => {
    const data = [0, 1, 2, 3, 4].map((x) => ({ x, y: 10 * x }));
    const { el } = draw({ data, showTrendLine: true, yAxis: { min: 10, max: 20 } });
    const [, y1, , y2] = line(el)!;
    expect(Math.min(y1, y2)).toBeGreaterThanOrEqual(0);
    expect(Math.max(y1, y2)).toBeLessThanOrEqual(240);
  });
});

describe('data shapes', () => {
  it.each<[string, Partial<Omit<ScatterChartOptions, 'data'>> & { data: unknown }]>([
    ['no data', { data: [] }],
    ['a series without points', { data: [{ id: 'a', name: 'A', data: [] }] }],
    ['one point', { data: [{ x: 4, y: 9 }] }],
    ['one date', { data: [{ x: new Date(2026, 0, 1), y: 9 }] }],
    ['equal points', { data: [1, 2, 3].map(() => ({ x: 5, y: 5, size: 2 })) }],
    ['all zero', { data: [1, 2, 3].map(() => ({ x: 0, y: 0, size: 0 })) }],
    ['negative values', { data: points.map(({ x, y }) => ({ x: -x, y: -y })) }],
    [
      'null, NaN and Infinity',
      {
        data: [
          null,
          { x: null, y: 1 },
          { x: 1, y: null },
          { x: NaN, y: 1 },
          { x: 1, y: Infinity },
          { x: -Infinity, y: 2 },
          { x: new Date(NaN), y: 2 },
          { x: 'Monday', y: 2 },
          { x: 3, y: 3, size: NaN },
          { x: 4, y: 4, size: Infinity },
        ],
      },
    ],
    [
      'huge values',
      {
        data: [
          { x: 1e308, y: -1e308 },
          { x: -1e308, y: 1e308 },
        ],
      },
    ],
    [
      'values closer than a step can tell',
      {
        data: [
          { x: 1e16, y: 1 },
          { x: 1e16 + 4, y: 2 },
        ],
      },
    ],
    ['inverted bounds', { data: points, xAxis: { min: 40, max: 0 } }],
    ['equal bounds', { data: points, yAxis: { min: 5, max: 5 } }],
    ['a chart smaller than its padding', { data: points, width: 20, height: 20 }],
  ])('draws %s without NaN', (_name, options) => {
    const { el } = draw({ showTrendLine: true, ...options } as ScatterChartOptions);
    expect(markup(el.querySelector('svg')!)).not.toMatch(/NaN|Infinity|undefined/);
    for (const marker of markers(el)) {
      marker.focus();
      expect(markup(el.querySelector('svg')!)).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('draws only the points that have both coordinates', () => {
    const { el } = draw({ data: [{ x: 1, y: null }, { x: 2, y: 2 }, null] as ScatterPoint[] });
    expect(markers(el)).toHaveLength(1);
    expect(texts(el, 'tbody tr')).toEqual(['122']);
  });

  it('draws all of 10,000 points, with an interactive mark for each outlier', () => {
    const cloud: ScatterPoint[] = Array.from({ length: 10_000 }, (_, i) => ({
      x: 50 + 10 * Math.sin(i * 12.9898),
      y: 50 + 10 * Math.cos(i * 78.233),
    }));
    cloud.push({ x: 150, y: 150, label: 'outlier' });
    const { el, chart } = draw({ data: cloud, maxPoints: 500 });
    const drawn = [...el.querySelectorAll('.cyber-chart__markers path')].reduce(
      (sum, path) => sum + path.getAttribute('d')!.split('M').length - 1,
      0
    );
    expect(drawn).toBe(10_001);
    expect(markers(el).length).toBeLessThanOrEqual(500);
    expect(markers(el).length).toBeGreaterThan(100);
    expect(byLabel(el, 'outlier')).toBeDefined();
    expect(el.querySelector('desc')!.textContent).toContain('10001 points');
    expect(el.querySelector('caption')!.textContent).toContain('first 500 of 10001 rows');
    expect(texts(el, 'tbody tr:last-child td')).toHaveLength(2);
    chart.update(points);
    expect(el.querySelector('.cyber-chart__marker-cloud')).toBeNull();
  });

  it('leaves hidden series out of the marks, the axes and the table', () => {
    const data: ScatterSeries[] = [
      { id: 'a', name: 'A', data: [{ x: 9000, y: 9000 }], visible: false },
      { id: 'b', name: 'B', data: points },
    ];
    const { el } = draw({ data });
    expect(markers(el)).toHaveLength(3);
    expect(markers(el)[0].style.getPropertyValue('fill')).toContain('--cyber-magenta-500');
    expect(texts(el, '.cyber-chart__tick-label').join()).not.toContain('9,000');
    expect(texts(el, 'tbody td').join()).not.toContain('9,000');
  });
});

describe('instances', () => {
  it('never share an id, and every reference resolves in its own chart', () => {
    const charts = [1, 2].map(() => draw({ data: points, scanlines: true }));
    const ids = [...document.querySelectorAll('svg [id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { el } of charts) {
      const references = [...markup(el).matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]);
      expect(references.length).toBeGreaterThanOrEqual(2);
      for (const id of references) {
        expect(el.querySelector(`[id="${id}"]`), id).not.toBeNull();
      }
    }
  });

  it('come from createChart, update in place and leave nothing behind', () => {
    const el = mount();
    const chart = createChart('scatter', el, { ...quiet, data: points, responsive: true });
    const svg = chart.getSVG();
    chart.update([{ x: 1, y: 1 }]);
    expect(chart.getSVG()).toBe(svg);
    expect(markers(el)).toHaveLength(1);
    markers(el)[0].focus();
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull();
    chart.destroy();
    chart.destroy();
    expect(el.childNodes).toHaveLength(0);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });
});

describe('keyboard and pointer', () => {
  const grid: ScatterPoint[] = [
    { x: 1, y: 1, label: 'bottom left' },
    { x: 1.2, y: 9, label: 'top left' },
    { x: 9, y: 1.2, label: 'bottom right' },
    { x: 9.2, y: 9.2, label: 'top right' },
  ];
  const focused = () => document.activeElement!.getAttribute('aria-label')!.split(':')[0];

  it('moves through the points as they lie on screen', () => {
    // Data order differs from the layout on purpose
    const { el } = draw({ data: [grid[3], grid[0], grid[2], grid[1]] });
    const start = el.querySelector<SVGElement>('[tabindex="0"]')!;
    start.focus();
    expect(focused()).toBe('bottom left');
    const steps: Array<[string, string]> = [
      ['ArrowUp', 'top left'],
      ['ArrowUp', 'top right'],
      ['ArrowUp', 'top right'],
      ['ArrowDown', 'bottom right'],
      ['ArrowDown', 'bottom left'],
      ['ArrowLeft', 'bottom left'],
      ['ArrowRight', 'top left'],
      ['ArrowRight', 'bottom right'],
      ['End', 'top right'],
      ['Home', 'bottom left'],
    ];
    for (const [key, label] of steps) {
      press(document.activeElement!, key);
      expect(focused(), key).toBe(label);
      expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    }
  });

  it('projects the active point onto both axes, unless crosshair is off', () => {
    const { el, chart } = draw({
      data: [
        { x: 12.5, y: 400 },
        { x: 20, y: 900 },
      ],
    });
    markers(el)[0].focus();
    expect(texts(el, '.cyber-chart__readout')).toEqual(['400', '12.5']);
    press(markers(el)[0], 'Escape');
    expect(el.querySelector('.cyber-chart__cursor')).toBeNull();
    chart.setOptions({ crosshair: false });
    // The focus stayed on the mark, dismissed as it was
    expect(document.activeElement).toBe(markers(el)[0]);
    expect(el.querySelector('.cyber-chart__cursor')).toBeNull();
    markers(el)[0].blur();
    markers(el)[0].focus();
    expect(el.querySelector('.cyber-chart__readout')).toBeNull();
    expect(el.querySelector('.cyber-chart__reticle')).not.toBeNull();
  });

  it('shows every value in the tooltip and emits its events', () => {
    const data: ScatterSeries[] = [
      { id: 'n', name: 'North', data: [{ x: 12, y: 3200, size: 40, label: 'Oslo' }] },
      { id: 's', name: 'South', data: [{ x: 20, y: 100 }] },
    ];
    const { el, chart } = draw({ data });
    const seen: unknown[] = [];
    chart.on<{ point: ScatterPoint; series: ScatterSeries }>('pointHover', (e) =>
      seen.push(['hover', e.data.point.label, e.data.series.id])
    );
    chart.on<{ point: ScatterPoint }>('pointClick', (e) => seen.push(['click', e.data.point.x]));
    markers(el)[0].focus();
    const tooltip = document.querySelector('[role="tooltip"]')!;
    expect(texts(tooltip, 'strong')).toEqual(['North, Oslo', '12', '3,200', '40']);
    press(markers(el)[0], 'Enter');
    expect(seen).toEqual([
      ['hover', 'Oslo', 'n'],
      ['click', 12],
    ]);
  });
});

describe('accessibility and preferences', () => {
  it('names, summarises and tabulates the data', () => {
    const { el } = draw({
      data: [
        { id: 'a', name: 'A', data: [{ x: 1, y: 2, label: 'first' }] },
        { id: 'b', name: 'B', data: [{ x: 3, y: 4 }] },
      ],
      xAxis: { label: 'Load' },
    });
    expect(el.querySelector('title')!.textContent).toBe('Scatter chart');
    expect(el.querySelector('desc')!.textContent).toBe(
      '2 series, 2 points. Load 1 to 3, y 2 to 4.'
    );
    expect(texts(el, 'th[scope="col"]')).toEqual(['Point', 'Series', 'Load', 'y']);
    expect([...el.querySelectorAll('tbody tr')].map((row) => texts(row, 'th, td'))).toEqual([
      ['first', 'A', '1', '2'],
      ['2', 'B', '3', '4'],
    ]);
  });

  it('writes labels as text and refuses colours that load something', () => {
    const { el } = draw({
      data: [
        {
          x: 1,
          y: 1,
          label: '<img src=x onerror=alert(1)>',
          color: 'url(https://example.com/x.svg#a)',
        },
      ],
    });
    markers(el)[0].focus();
    expect(document.querySelector('img')).toBeNull();
    expect(markup(el)).not.toContain('example.com');
  });

  it('pops the markers in, but not under reduced motion', () => {
    const scaled = (el: Element) => el.querySelectorAll('[style*="scale"]').length;
    expect(scaled(draw({ data: points, animate: true }).el)).toBe(3);
    document.documentElement.setAttribute('data-motion', 'reduce');
    expect(scaled(draw({ data: points, animate: true }).el)).toBe(0);
  });

  it('drops the glow in high contrast', () => {
    expect(draw({ data: points }).el.querySelector('[filter]')).not.toBeNull();
    document.documentElement.setAttribute('data-contrast', 'high');
    expect(draw({ data: points }).el.querySelector('[filter]')).toBeNull();
  });
});
