// @vitest-environment happy-dom
/**
 * Radar chart: geometry, per-axis scales, labels that neither collide nor
 * clip, data edge cases, keyboard and accessibility.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RadarChart } from '../src/charts/RadarChart';
import { createChart } from '../src/index';
import { textWidth } from '../src/utils/format';

import { markup, mount, press, resetDocument, texts } from './helpers/dom';

import type { DataPoint, DataSeries, RadarChartOptions } from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const AXES = ['Stealth', 'Netrunning', 'Firepower', 'Armor'];
const points = (values: unknown[], names: string[] = AXES): DataPoint[] =>
  names.map((x, i) => ({ x, y: values[i] as number }));
const series = (id: string, name: string, values: unknown[]): DataSeries => ({
  id,
  name,
  data: points(values),
});

beforeEach(() => {
  resetDocument();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function draw(options: RadarChartOptions, width = 400, height = 360) {
  const el = mount(width, height);
  const chart = new RadarChart(el, { ...quiet, width, height, ...options });
  return { el, chart };
}

/** Vertices of a path written as absolute M/L commands */
function vertices(path: Element): Array<[number, number]> {
  return [...path.getAttribute('d')!.matchAll(/[ML]\s*(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
}

const outline = (el: Element, index = 0) =>
  vertices(el.querySelectorAll('.cyber-chart__line')[index]);
const distance = ([x, y]: [number, number]) => Math.hypot(x, y);
const markers = (el: Element) => [...el.querySelectorAll<SVGElement>('.cyber-chart__marker')];

/** Radius of the outer grid ring */
function gridRadius(el: Element): number {
  return distance(vertices(el.querySelector('.cyber-chart__radar-spokes')!)[1]);
}

interface Box {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Estimated boxes of the axis labels, in chart coordinates */
function labelBoxes(el: Element): Box[] {
  return [...el.querySelectorAll('.cyber-chart__axis-label, .cyber-chart__axis-range')].map(
    (node) => {
      const text = node.lastChild!.textContent!;
      const width = textWidth(text, Number(node.getAttribute('font-size')));
      const x = Number(node.getAttribute('x'));
      const y = Number(node.getAttribute('y'));
      const anchor = node.getAttribute('text-anchor');
      const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
      return { text, left, right: left + width, top: y - 6, bottom: y + 6 };
    }
  );
}

describe('geometry', () => {
  it('places values clockwise from twelve o’clock, proportional to the scale', () => {
    const { el } = draw({ data: points([100, 50, 25, 0]), max: 100 });
    const radius = gridRadius(el);
    const [top, right, bottom, left] = outline(el);
    expect(top[0]).toBeCloseTo(0);
    expect(top[1]).toBeCloseTo(-radius, 1);
    expect(right[0]).toBeCloseTo(radius / 2, 1);
    expect(bottom[1]).toBeCloseTo(radius / 4, 1);
    expect(distance(left)).toBeCloseTo(0);
  });

  it('starts at startAngle', () => {
    const { el } = draw({ data: points([100, 50, 25, 10]), max: 100, startAngle: 90 });
    const [first] = outline(el);
    expect(first[0]).toBeCloseTo(gridRadius(el), 1);
    expect(first[1]).toBeCloseTo(0, 1);
  });

  it('gives an axis its own maximum and writes the scales under the names', () => {
    const { el } = draw({
      axes: [{ name: 'Speed', max: 320 }, { name: 'Range', max: 800 }, 'Payload'],
      data: points([160, 400, 5], ['Speed', 'Range', 'Payload']),
      max: 10,
    });
    const radii = outline(el).map(distance);
    for (const radius of radii) {
      expect(radius).toBeCloseTo(gridRadius(el) / 2, 1);
    }
    expect(texts(el, '.cyber-chart__axis-range')).toEqual(['0–320', '0–800', '0–10']);
    // Ring values would be wrong for two of the three axes
    expect(el.querySelector('.cyber-chart__level-label')).toBeNull();
  });

  it('keeps a value beyond the maximum on the outer ring and still tells its number', () => {
    const { el } = draw({ data: points([250, 50, 50, 50]), max: 100 });
    expect(distance(outline(el)[0])).toBeCloseTo(gridRadius(el), 1);
    expect(markers(el)[0].getAttribute('aria-label')).toBe('Stealth: 250');
  });

  it('puts round values on the rings', () => {
    const { el } = draw({ data: points([87, 12, 40, 66]) });
    expect(texts(el, '.cyber-chart__level-label')).toEqual(['100', '80', '60', '40', '20']);
  });

  it('lowers the centre for negative data', () => {
    const { el } = draw({ data: points([-20, 10, 20, 5]) });
    const radii = outline(el).map(distance);
    expect(radii[0]).toBeCloseTo(0);
    expect(Math.max(...radii)).toBeCloseTo(gridRadius(el), 1);
  });

  it('draws polygon rings by default and circles on request', () => {
    const { el, chart } = draw({ data: points([1, 2, 3, 4]) });
    const rings = () => el.querySelector('.cyber-chart__radar-rings')!.getAttribute('d');
    expect(rings()).not.toMatch(/a/i);
    chart.setOptions({ gridShape: 'circle' });
    expect(rings()).toMatch(/a/i);
  });
});

describe('axes and data', () => {
  it('orders the axes by the axes option and reports points on unknown ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = draw({ data: points([1, 2, 3, 4]), axes: ['Armor', 'Stealth', 'Firepower'] });
    expect(texts(el, 'tbody th')).toEqual(['Armor', 'Stealth', 'Firepower']);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Netrunning'));
  });

  it('opens the outline at a missing value, or joins it with connectNulls', () => {
    const { el, chart } = draw({ data: points([10, 20, null, 30]) });
    const line = () => el.querySelector('.cyber-chart__line')!.getAttribute('d')!;
    // Armor, Stealth, Netrunning: one run across the first axis
    expect(outline(el)).toHaveLength(3);
    expect(line()).not.toContain('Z');
    chart.setOptions({ connectNulls: true });
    expect(line()).toContain('Z');
    expect(markers(el)).toHaveLength(3);
  });

  it('leaves out hidden series but keeps the colours of the others', () => {
    const two = [series('a', 'A', [1, 2, 3, 4]), series('b', 'B', [4, 3, 2, 1])];
    const stroke = (el: Element) =>
      el.querySelector<SVGElement>('[data-series-id="b"] path')!.style.getPropertyValue('fill');
    const shown = draw({ data: two });
    const hidden = draw({ data: [{ ...two[0], visible: false }, two[1]] });
    expect(hidden.el.querySelector('[data-series-id="a"]')).toBeNull();
    expect(stroke(hidden.el)).toBe(stroke(shown.el));
    expect(texts(hidden.el, 'th[scope="col"]')).toEqual(['Axis', 'B']);
  });

  const many = Array.from({ length: 10_000 }, (_, i) => ({ x: `axis ${i}`, y: i % 97 }));
  it.each<[string, Partial<RadarChartOptions> & { data: DataPoint[] }]>([
    ['no data', { data: [] }],
    ['no data but axes', { data: [], axes: AXES }],
    ['one axis', { data: points([5], ['Only']) }],
    ['two axes', { data: points([5, 8], ['Up', 'Down']) }],
    ['equal values', { data: points([7, 7, 7, 7]) }],
    ['all zero', { data: points([0, 0, 0, 0]) }],
    ['all negative', { data: points([-1, -2, -3, -4]) }],
    ['null, NaN and Infinity', { data: points([null, NaN, Infinity, -Infinity]) }],
    ['null points', { data: [null, ...points([1, 2, 3, 4])] as DataPoint[] }],
    ['tiny values', { data: points([1e-12, 2e-12, 3e-12, 0]) }],
    ['huge values', { data: points([1e308, -1e308, 1e307, 0]) }],
    ['inverted bounds', { data: points([1, 2, 3, 4]), min: 10, max: 5 }],
    ['broken options', { data: points([1, 2, 3, 4]), levels: NaN, startAngle: NaN, max: NaN }],
    ['a chart smaller than its padding', { data: points([1, 2, 3, 4]), width: 16, height: 16 }],
    ['10,000 axes', { data: many }],
  ])('draws %s without NaN', (_name, options) => {
    for (const gridShape of ['polygon', 'circle'] as const) {
      const { el } = draw({ gridShape, ...options });
      expect(markup(el.querySelector('svg')!)).not.toMatch(/NaN|Infinity|undefined/);
      el.remove();
    }
  });

  it('draws two axes as a line that the glow filter cannot hide', () => {
    const { el } = draw({ data: points([5, 8], ['Up', 'Down']) });
    expect(outline(el)).toHaveLength(2);
    expect(el.querySelector('filter')!.getAttribute('filterUnits')).toBe('userSpaceOnUse');
  });
});

describe('axis labels', () => {
  const NAMES = [
    'Speed',
    'Infrastructure reliability',
    'Load',
    'Mean time to recovery',
    'Unbreakable',
  ];

  it.each([
    [390, 360],
    [240, 240],
    [900, 400],
  ])('never overlap or leave a %i×%i chart, whatever the number of axes', (width, height) => {
    for (const count of [1, 2, 3, 4, 5, 6, 8, 11, 12, 16, 24, 37]) {
      const names = Array.from({ length: count }, (_, i) => `${NAMES[i % NAMES.length]} ${i}`);
      const { el } = draw(
        { data: names.map((x) => ({ x, y: 5 })), dataTable: false },
        width,
        height
      );
      const boxes = labelBoxes(el);
      expect(boxes.length).toBeGreaterThan(0);
      boxes.forEach((a, i) => {
        const at = `${count} axes, "${a.text}"`;
        expect(a.left, at).toBeGreaterThanOrEqual(0);
        expect(a.right, at).toBeLessThanOrEqual(width);
        expect(a.top, at).toBeGreaterThanOrEqual(0);
        expect(a.bottom, at).toBeLessThanOrEqual(height);
        for (const b of boxes.slice(i + 1)) {
          const apart =
            a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
          expect(apart, `${at} and "${b.text}"`).toBe(true);
        }
      });
      el.remove();
    }
  });

  it('shorten the name at the top rather than drop its neighbours', () => {
    const names = [
      'Counterintelligence operations',
      ...Array.from({ length: 15 }, (_, i) => `N${i}`),
    ];
    const { el } = draw({ data: names.map((x) => ({ x, y: 5 })) }, 340, 340);
    const labels = texts(el, '.cyber-chart__axis-label');
    expect(labels.some((label) => label.includes('…'))).toBe(true);
    expect(labels.filter((label) => /^N\d+$/.test(label))).toHaveLength(15);
  });

  it('wraps a long name and keeps the full one as its title', () => {
    const names = ['Infrastructure reliability', 'Cost', 'Speed', 'Load'];
    const { el } = draw({ data: points([1, 2, 3, 4], names) }, 600, 400);
    const labels = [...el.querySelectorAll('.cyber-chart__axis-label')];
    expect(labels.slice(0, 2).map((label) => label.lastChild!.textContent)).toEqual([
      'Infrastructure',
      'reliability',
    ]);
    expect(labels[0].querySelector('title')!.textContent).toBe('Infrastructure reliability');
  });
});

describe('telling series apart', () => {
  const two = [series('a', 'Netrunner', [70, 95, 35, 25]), series('b', 'Solo', [45, 20, 92, 85])];

  it('gives each series its own marker shape and repeats it in the legend', () => {
    const { el } = draw({ data: two });
    const commands = (path: Element) => path.getAttribute('d')!.replace(/[^a-z]/gi, '');
    const shape = (id: string) => commands(el.querySelector(`[data-series-id="${id}"] path`)!);
    expect(shape('a')).not.toBe(shape('b'));
    const icons = [...el.querySelectorAll('.cyber-chart__legend-icon')].map(commands);
    expect(icons).toEqual([shape('a'), shape('b')]);
  });

  it('keeps every legend entry inside a narrow chart', () => {
    const data = Array.from({ length: 9 }, (_, i) =>
      series(`s${i}`, `Squad number ${i}`, [1, 2, 3, 4])
    );
    for (const position of ['top', 'bottom', 'left', 'right'] as const) {
      const { el } = draw({ data, legend: { position } }, 300, 320);
      const labels = [...el.querySelectorAll('.cyber-chart__legend-text')];
      expect(labels.length).toBeGreaterThan(1);
      for (const label of labels) {
        const x = Number(label.getAttribute('x'));
        const width = textWidth(label.lastChild!.textContent!, 11);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + width).toBeLessThanOrEqual(300);
      }
    }
  });

  it('counts the series a small chart has no room to name', () => {
    const data = Array.from({ length: 40 }, (_, i) => series(`s${i}`, `Squad ${i}`, [1, 2, 3, 4]));
    const { el } = draw({ data }, 300, 240);
    const labels = texts(el, '.cyber-chart__legend-text');
    const hidden = Number(/^\+(\d+)$/.exec(labels[labels.length - 1])![1]);
    expect(labels.length - 1 + hidden).toBe(40);
  });
});

describe('instances', () => {
  it('never share an id, and every reference resolves in its own chart', () => {
    const a = draw({ data: points([1, 2, 3, 4]), scanlines: true });
    const b = draw({ data: points([1, 2, 3, 4]), scanlines: true });
    const ids = [...document.querySelectorAll('svg [id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { el } of [a, b]) {
      const references = [...markup(el).matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]);
      expect(references.length).toBeGreaterThanOrEqual(3);
      for (const id of references) {
        expect(el.querySelector(`[id="${id}"]`), id).not.toBeNull();
      }
    }
  });

  it('come from createChart and update in place', () => {
    const el = mount();
    const chart = createChart('radar', el, { ...quiet, data: points([1, 2, 3, 4]) });
    const svg = chart.getSVG();
    chart.update(points([5, 6, 7], ['A', 'B', 'C']));
    expect(chart.getSVG()).toBe(svg);
    expect(texts(el, 'tbody th')).toEqual(['A', 'B', 'C']);
  });

  it('leave nothing behind after destroy', () => {
    const { el, chart } = draw({ data: points([1, 2, 3, 4]), responsive: true });
    markers(el)[0].focus();
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull();
    chart.destroy();
    chart.destroy();
    expect(el.childNodes).toHaveLength(0);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });
});

describe('keyboard and pointer', () => {
  const two = [series('a', 'Netrunner', [70, 95, 35, 25]), series('b', 'Solo', [45, 20, 92, 85])];
  const focused = () => document.activeElement!.getAttribute('aria-label');

  it('walks round the axes with left and right, across the series with up and down', () => {
    const { el } = draw({ data: two });
    expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    markers(el)[0].focus();
    expect(focused()).toBe('Netrunner, Stealth: 70');
    const steps: Array<[string, string]> = [
      ['ArrowRight', 'Netrunner, Netrunning: 95'],
      ['ArrowRight', 'Netrunner, Firepower: 35'],
      ['ArrowUp', 'Solo, Firepower: 92'],
      ['ArrowUp', 'Solo, Firepower: 92'],
      ['ArrowDown', 'Netrunner, Firepower: 35'],
      ['Home', 'Netrunner, Stealth: 70'],
      ['ArrowLeft', 'Netrunner, Armor: 25'],
      ['End', 'Solo, Armor: 85'],
    ];
    for (const [key, label] of steps) {
      press(document.activeElement!, key);
      expect(focused(), key).toBe(label);
      expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
      expect(document.activeElement!.getAttribute('tabindex')).toBe('0');
    }
  });

  it('marks the active value under any classPrefix', () => {
    const { el } = draw({ data: points([1, 2, 3]), classPrefix: 'my:chart' });
    el.querySelector<SVGElement>('[data-item]')!.focus();
    expect(el.querySelectorAll('[class="my:chart__cursor"]')).toHaveLength(1);
  });

  it('marks the active value, shows its tooltip and emits its events', () => {
    const { el, chart } = draw({ data: two });
    const seen: unknown[] = [];
    chart.on<{ point: DataPoint; series: DataSeries }>('pointHover', (e) =>
      seen.push(['hover', e.data.point.y, e.data.series.id])
    );
    chart.on<{ point: DataPoint }>('pointClick', (e) => seen.push(['click', e.data.point.y]));
    const [first] = markers(el);
    first.focus();
    expect(el.querySelectorAll('.cyber-chart__reticle')).toHaveLength(1);
    expect(document.querySelector('[role="tooltip"]')!.textContent).toBe('NetrunnerStealth: 70');
    press(first, 'Enter');
    expect(seen).toEqual([
      ['hover', 70, 'a'],
      ['click', 70],
    ]);
    press(first, 'Escape');
    expect(el.querySelector('.cyber-chart__reticle')).toBeNull();
  });
});

describe('accessibility and preferences', () => {
  it('names, summarises and tabulates the data', () => {
    const { el, chart } = draw({
      data: [series('a', 'Alpha', [1, 2, null, 4])],
      formatValue: (value) => `${value} pt`,
    });
    const svg = el.querySelector('svg')!;
    expect(svg.querySelector('title')!.textContent).toBe('Radar chart');
    expect(svg.querySelector('desc')!.textContent).toBe(
      '1 series, 3 points. Alpha: min 1, max 4. 4 axes: Stealth, Netrunning, Firepower, Armor.'
    );
    expect([...el.querySelectorAll('tbody tr')].map((row) => texts(row, 'th, td'))).toEqual([
      ['Stealth', '1 pt'],
      ['Netrunning', '2 pt'],
      ['Firepower', ''],
      ['Armor', '4 pt'],
    ]);
    chart.setOptions({ axes: [{ name: 'Stealth', max: 10 }, 'Armor'] });
    expect(texts(el, 'th[scope="col"]')).toEqual(['Axis', 'Alpha', 'Range']);
  });

  it('writes names as text and refuses colours that load something', () => {
    const { el } = draw({
      data: [
        {
          id: 'x',
          name: '<img src=x onerror=alert(1)>',
          color: 'url(https://example.com/x.svg#a)',
          data: points([1, 2, 3, 4]),
        },
        series('y', 'Y', [1, 2, 3, 4]),
      ],
    });
    markers(el)[0].focus();
    expect(document.querySelector('img')).toBeNull();
    expect(markup(el)).not.toContain('example.com');
  });

  it('grows from the centre, but not under reduced motion', () => {
    const data = points([1, 2, 3, 4]);
    const scaled = (el: Element) => el.querySelectorAll('[style*="scale"]').length;
    expect(scaled(draw({ data, animate: true }).el)).toBeGreaterThan(0);
    document.documentElement.setAttribute('data-motion', 'reduce');
    expect(scaled(draw({ data, animate: true }).el)).toBe(0);
  });

  it('drops the glow and the ring tint in high contrast', () => {
    document.documentElement.setAttribute('data-contrast', 'high');
    const { el } = draw({ data: points([1, 2, 3, 4]) });
    expect(el.querySelector('[filter]')).toBeNull();
    expect(el.querySelector('.cyber-chart__radar-rings')!.getAttribute('fill')).toBe('none');
  });
});
