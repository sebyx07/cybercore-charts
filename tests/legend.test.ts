// @vitest-environment happy-dom
/**
 * Legends of the line, bar and donut charts: the drawing that has always
 * fitted stays as it was, and every other one stays inside the chart.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { BarChart } from '../src/charts/BarChart';
import { DonutChart } from '../src/charts/DonutChart';
import { LineChart } from '../src/charts/LineChart';
import { textWidth } from '../src/utils/format';

import { mount, resetDocument, texts } from './helpers/dom';

import type { DataSeries, DonutSegment, LegendConfig } from '../src/types';

const quiet = { animate: false, glow: false, locale: 'en-US' } as const;
const NAMES = ['Download', 'Upload', 'WebSocket sessions', 'Errors'];

const series = (count: number): DataSeries[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    name: NAMES[i % NAMES.length],
    data: [
      { x: 'Mon', y: i + 1 },
      { x: 'Tue', y: i + 4 },
    ],
  }));

const segments = (values: Record<string, number>): DonutSegment[] =>
  Object.entries(values).map(([label, value]) => ({ label, value }));

interface Box {
  text: string;
  left: number;
  right: number;
  y: number;
}

/** Entries as their x and y attributes place them. The icon starts 20 px before the text; "+n" has none */
function entries(el: Element): Box[] {
  return [...el.querySelectorAll('.cyber-chart__legend-text')].map((node) => {
    const text = node.lastChild!.textContent!;
    const x = Number(node.getAttribute('x'));
    return {
      text,
      left: text.startsWith('+') ? x : x - 20,
      right: x + textWidth(text, 11),
      y: Number(node.getAttribute('y')),
    };
  });
}

function expectInside(boxes: Box[], width: number, height: number, at: string): void {
  for (const box of boxes) {
    expect(box.left, `${at}: ${box.text}`).toBeGreaterThanOrEqual(0);
    expect(box.right, `${at}: ${box.text}`).toBeLessThanOrEqual(width);
    expect(box.y, `${at}: ${box.text}`).toBeGreaterThanOrEqual(6);
    expect(box.y, `${at}: ${box.text}`).toBeLessThanOrEqual(height - 6);
  }
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(i + 1)) {
      const apart = a.right <= b.left || b.right <= a.left || Math.abs(a.y - b.y) >= 12;
      expect(apart, `${at}: "${a.text}" and "${b.text}"`).toBe(true);
    }
  });
}

const PLACES: Array<LegendConfig | undefined> = [
  undefined,
  ...(['top', 'bottom', 'left', 'right'] as const).flatMap((position) =>
    (['start', 'center', 'end'] as const).map((align) => ({ position, align }))
  ),
];

const legendOf = (el: Element) => el.querySelector('.cyber-chart__legend')!;

afterEach(resetDocument);

describe('a legend that fits', () => {
  it('is drawn as in 0.3.0 on a line chart', () => {
    const el = mount();
    new LineChart(el, { ...quiet, data: series(4), width: 400 });
    expect(legendOf(el).outerHTML).toMatchInlineSnapshot(
      `"<g class="cyber-chart__legend" aria-hidden="true"><line x1="0" y1="15" x2="12" y2="15" style="stroke: var(--cyber-cyan-500, #00f0ff);" stroke-width="2"></line><text x="20" y="15" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Download</text><line x1="100" y1="15" x2="112" y2="15" style="stroke: var(--cyber-magenta-500, #ff00aa);" stroke-width="2"></line><text x="120" y="15" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Upload</text><line x1="200" y1="15" x2="212" y2="15" style="stroke: var(--cyber-yellow-500, #f0ff00);" stroke-width="2"></line><text x="220" y="15" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text"><title>WebSocket sessions</title>WebSocket…</text><line x1="300" y1="15" x2="312" y2="15" style="stroke: var(--cyber-violet-500, #a35cff);" stroke-width="2"></line><text x="320" y="15" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Errors</text></g>"`
    );
  });

  it('is drawn as in 0.3.0 on a bar chart', () => {
    const el = mount();
    new BarChart(el, { ...quiet, data: series(2), width: 640 });
    expect(legendOf(el).outerHTML).toMatchInlineSnapshot(
      `"<g class="cyber-chart__legend" aria-hidden="true"><rect x="440" y="9" width="12" height="12" style="fill: var(--cyber-cyan-500, #00f0ff);" rx="2"></rect><text x="460" y="15" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Download</text><rect x="540" y="9" width="12" height="12" style="fill: var(--cyber-magenta-500, #ff00aa);" rx="2"></rect><text x="560" y="15" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Upload</text></g>"`
    );
  });

  it('leaves the whole donut as in 0.3.0', () => {
    const el = mount();
    new DonutChart(el, { ...quiet, data: segments({ Online: 70, Idle: 20, Down: 10 }) });
    expect(el.querySelector('.cyber-chart__area')!.outerHTML).toMatchInlineSnapshot(
      `"<g class="cyber-chart__area"><g class="cyber-chart__segments"><path d="M 70.00304609687217 149.65095187125434 A 20 20 0 1 1 96.51136308914315 168.91037151198634 L 93.90681785348589 161.3462229071918 A 12 12 0 1 0 78.0018276581233 149.7905711227526 Z" style="stroke: var(--color-bg-primary, #06061a); fill: var(--cyber-cyan-500, #00f0ff); transform-origin: 90px 150px;" stroke-width="1" class="cyber-chart__segment" stroke-linecap="round" stroke-linejoin="round" data-index="0" data-value="70" data-label="Online" data-item="0" tabindex="0" role="img" aria-label="Online: 70 (70%)"></path><path d="M 95.84743409445474 169.1260951192607 A 20 20 0 0 1 74.02728979905415 162.03630046304096 L 80.41637387943248 157.2217802778246 A 12 12 0 0 0 93.50846045667285 161.4756570715564 Z" style="stroke: var(--color-bg-primary, #06061a); fill: var(--cyber-magenta-500, #ff00aa); transform-origin: 90px 150px;" stroke-width="1" class="cyber-chart__segment" stroke-linecap="round" stroke-linejoin="round" data-index="1" data-value="20" data-label="Idle" data-item="1" tabindex="-1" role="img" aria-label="Idle: 20 (20%)"></path><path d="M 73.61695911422018 161.47152872702094 A 20 20 0 0 1 70.00304609687217 150.34904812874566 L 78.0018276581233 150.2094288772474 A 12 12 0 0 0 80.17017546853211 156.88291723621256 Z" style="stroke: var(--color-bg-primary, #06061a); fill: var(--cyber-yellow-500, #f0ff00); transform-origin: 90px 150px;" stroke-width="1" class="cyber-chart__segment" stroke-linecap="round" stroke-linejoin="round" data-index="2" data-value="10" data-label="Down" data-item="2" tabindex="-1" role="img" aria-label="Down: 10 (10%)"></path></g><g class="cyber-chart__labels" aria-hidden="true"><text x="113.51141009169892" y="117.6393202250021" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__label"><title>Online (70%)</title>Online (…</text><text x="77.63932022500212" y="188.04226065180615" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="end" dominant-baseline="middle" class="cyber-chart__label">Idle (20%)</text><text x="51.95773934819386" y="162.3606797749979" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="end" dominant-baseline="middle" class="cyber-chart__label"><title>Down (10%)</title>Down (…</text></g><g class="cyber-chart__legend" aria-hidden="true"><rect x="200" y="108" width="12" height="12" style="fill: var(--cyber-cyan-500, #00f0ff);" class="cyber-chart__legend-icon"></rect><text x="220" y="114" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Online (70%)</text><rect x="200" y="132" width="12" height="12" style="fill: var(--cyber-magenta-500, #ff00aa);" class="cyber-chart__legend-icon"></rect><text x="220" y="138" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Idle (20%)</text><rect x="200" y="156" width="12" height="12" style="fill: var(--cyber-yellow-500, #f0ff00);" class="cyber-chart__legend-icon"></rect><text x="220" y="162" style="fill: var(--color-text-secondary, #dee2e6);" font-size="11" text-anchor="start" dominant-baseline="middle" class="cyber-chart__legend-text">Down (10%)</text></g></g>"`
    );
  });
});

describe('a legend that does not fit one row', () => {
  it.each([
    ['line', LineChart],
    ['bar', BarChart],
  ])('keeps every entry of a %s chart inside it, at any width and place', (_name, Chart) => {
    for (const width of [120, 280, 640]) {
      for (const count of [3, 24]) {
        for (const legend of PLACES) {
          const el = mount(width, 300);
          const data = series(count);
          new Chart(el, { ...quiet, data, width, height: 300, legend, dataTable: false });
          const at = `${width}px, ${count} series, ${legend?.position} ${legend?.align}`;
          const boxes = entries(el);
          expect(boxes.length, at).toBeGreaterThan(0);
          expectInside(boxes, width, 300, at);
          // Annotation labels read these attributes to stay clear of the legend
          expect(legendOf(el).closest('[transform]'), at).toBeNull();
          expect(legendOf(el).querySelector('[transform], [style*="transform"]'), at).toBeNull();
          el.remove();
        }
      }
    }
  });

  it('counts the entries there is no room for', () => {
    const el = mount(200, 200);
    new LineChart(el, { ...quiet, data: series(24), width: 200, height: 200 });
    const labels = entries(el).map((box) => box.text);
    const hidden = Number(/^\+(\d+)$/.exec(labels[labels.length - 1])?.[1]);
    expect(labels.length - 1 + hidden).toBe(24);
  });
});

describe('room for the legend', () => {
  /** Where the axes and the data are drawn, from their transform */
  const origin = (el: Element, part: string) =>
    /translate\(([\d.]+), ([\d.]+)\)/
      .exec(el.querySelector(`.cyber-chart__${part}`)!.getAttribute('transform')!)!
      .slice(1)
      .map(Number);
  const plotSize = (el: Element) => {
    const axis = [...el.querySelectorAll('.cyber-chart__axes line')].map((line) =>
      ['x1', 'x2', 'y1', 'y2'].map((name) => Number(line.getAttribute(name)))
    );
    return {
      width: Math.max(...axis.map(([x1, x2]) => Math.max(x1, x2))),
      height: Math.max(...axis.map(([, , y1, y2]) => Math.max(y1, y2))),
    };
  };

  it.each([
    ['line', LineChart, 'series'],
    ['bar', BarChart, 'bars'],
  ] as const)('is taken from the plot of a %s chart', (_, Chart, marks) => {
    for (const legend of PLACES) {
      const el = mount();
      const size = { width: 480, height: 320 };
      new Chart(el, { ...quiet, ...size, data: series(8), legend });
      const [left, top] = origin(el, 'axes');
      expect(origin(el, marks)).toEqual([left, top]);
      const { width, height } = plotSize(el);
      for (const box of entries(el)) {
        const at = `${JSON.stringify(legend)} ${box.text}`;
        const outside =
          box.right <= left ||
          box.left >= left + width ||
          box.y + 5 <= top ||
          box.y - 5 >= top + height;
        expect(outside, at).toBe(true);
      }
    }
  });

  it('is nothing for a legend that fits, is hidden, or has one entry', () => {
    for (const [data, legend] of [
      [series(2), undefined],
      [series(8), { show: false }],
      [series(1), { position: 'left' }],
    ] as const) {
      const el = mount();
      new LineChart(el, { ...quiet, data, legend, width: 480, height: 320 });
      expect(origin(el, 'axes')).toEqual([50, 20]);
      expect(plotSize(el)).toEqual({ width: 410, height: 260 });
    }
  });
});

describe('legend.position and legend.align', () => {
  it.each([
    ['line', LineChart],
    ['bar', BarChart],
  ])('move the legend of a %s chart', (_name, Chart) => {
    const place = (legend: LegendConfig) => {
      const el = mount(640, 300);
      new Chart(el, { ...quiet, data: series(2), width: 640, height: 300, legend });
      return entries(el);
    };
    const left = (legend: LegendConfig) => Math.min(...place(legend).map((box) => box.left));
    expect(left({ align: 'start' })).toBeLessThan(20);
    expect(left({ align: 'center' })).toBeGreaterThan(200);
    expect(left({ align: 'center' })).toBeLessThan(left({ align: 'end' }));
    expect(Math.max(...place({ position: 'top', align: 'start' }).map((box) => box.y))).toBe(15);
    expect(Math.min(...place({ position: 'bottom' }).map((box) => box.y))).toBeGreaterThan(280);
    expect(Math.max(...place({ position: 'left' }).map((box) => box.right))).toBeLessThan(150);
    expect(left({ position: 'right' })).toBeGreaterThan(490);
  });
});

describe('the donut legend', () => {
  const traffic = segments({ 'WebSocket sessions': 40, WebSocket: 35, Polling: 25 });
  const ring = (el: Element) => {
    const [x, y] = el
      .querySelector<SVGElement>('.cyber-chart__segment')!
      .style.transformOrigin.split(' ')
      .map(parseFloat);
    return { x, y };
  };

  it('stays clear of the edge when a name is cut', () => {
    const el = mount();
    new DonutChart(el, { ...quiet, data: traffic });
    expect(texts(el, '.cyber-chart__legend-text title')).toEqual([
      'WebSocket sessions (40%)',
      'WebSocket (35%)',
      'Polling (25%)',
    ]);
    for (const box of entries(el)) {
      // An ellipsis can be as wide as the font size
      const slack = box.text.endsWith('…') ? 11 - textWidth('…', 11) : 0;
      expect(box.right + slack, box.text).toBeLessThanOrEqual(300);
    }
    // A whole name says more than a cut one with half of its share
    expect(entries(el).map((box) => box.text)).toEqual(['WebSocket …', 'WebSocket', 'Polling']);
  });

  it('honours every place, beside the ring and inside the chart', () => {
    for (const legend of PLACES) {
      for (const [width, height] of [
        [260, 260],
        [480, 320],
      ]) {
        const el = mount(width, height);
        new DonutChart(el, { ...quiet, data: traffic, width, height, legend });
        const boxes = entries(el);
        const at = `${width}×${height}, ${legend?.position} ${legend?.align}`;
        expect(boxes, at).toHaveLength(3);
        expectInside(boxes, width, height, at);
        const { x, y } = ring(el);
        const position = legend?.position ?? 'right';
        if (position === 'top') {
          expect(Math.max(...boxes.map((box) => box.y)), at).toBeLessThan(y - 20);
        } else if (position === 'bottom') {
          expect(Math.min(...boxes.map((box) => box.y)), at).toBeGreaterThan(y + 20);
        } else if (position === 'left') {
          expect(Math.max(...boxes.map((box) => box.right)), at).toBeLessThan(x - 20);
        } else {
          expect(Math.min(...boxes.map((box) => box.left)), at).toBeGreaterThan(x + 20);
        }
        el.remove();
      }
    }
  });

  it('closes up and then counts when there are many segments', () => {
    for (const count of [12, 20, 60]) {
      const el = mount();
      const data = Array.from({ length: count }, (_, i) => ({ label: `Node ${i}`, value: 1 }));
      new DonutChart(el, { ...quiet, data, showLabels: false });
      expectInside(entries(el), 300, 300, `${count} segments`);
      const last = /^\+(\d+)$/.exec(entries(el).pop()!.text);
      expect(last ? entries(el).length - 1 + Number(last[1]) : entries(el).length).toBe(count);
    }
  });
});
