// @vitest-environment happy-dom
/**
 * Export: standalone SVG markup, PNG and file download. Rasterising needs a
 * real browser; here the canvas is a stand-in that records what it is given.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BarChart } from '../src/charts/BarChart';
import { HeatmapChart } from '../src/charts/HeatmapChart';
import { LineChart } from '../src/charts/LineChart';
import { downloadChart, toPNG } from '../src/utils/export';

import { mount, resetDocument } from './helpers/dom';

import type { DataPoint } from '../src/types';

const quiet = { animate: false } as const;
const data: DataPoint[] = [
  { x: 'Jan', y: 4 },
  { x: 'Feb', y: 9 },
];

function parse(svg: string): Document {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

beforeEach(() => {
  resetDocument();
  document.head.innerHTML = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('toSVG', () => {
  it('writes token values and stylesheet rules into the markup', () => {
    document.head.innerHTML = `<style>
      :root { --color-accent: #12ab34; --font-mono: Courier; }
      .cyber-chart__tick-label { font-size: 17px; }
    </style>`;
    const el = mount();
    const svg = new LineChart(el, { ...quiet, data, showArea: true }).toSVG();
    expect(svg).not.toContain('var(');
    const doc = parse(svg);
    expect(doc.querySelector('.cyber-chart__line')!.getAttribute('stroke')).toMatch(
      /#12ab34|rgb\(18, 171, 52\)/
    );
    expect(doc.querySelector('.cyber-chart__tick-label')!.getAttribute('font-size')).toBe('17px');
    expect(doc.documentElement.getAttribute('font-family')).toContain('Courier');
  });

  it('writes colours other tools may not read as rgba()', () => {
    const chart = new LineChart(mount(), { ...quiet, data });
    const original = globalThis.getComputedStyle.bind(globalThis);
    // happy-dom does not mix colours: this answers as a browser does
    vi.stubGlobal('getComputedStyle', (element: HTMLElement) => {
      if (element.tagName === 'I') {
        return { color: 'color(srgb 0.5 -0.01 1.2 / 0.25)' };
      }
      const style = original(element);
      return {
        getPropertyValue: (name: string) =>
          name === 'fill' && element.matches('circle')
            ? 'oklch(0.6 0.2 300 / 0.25)'
            : style.getPropertyValue(name),
      };
    });
    const svg = chart.toSVG();
    expect(parse(svg).querySelector('circle')!.getAttribute('fill')).toBe(
      'rgba(128, 0, 255, 0.25)'
    );
    expect(document.querySelector('i')).toBeNull();
  });

  it.each(['sequential', 'diverging'] as const)(
    'writes the cells of a %s heatmap as rgba()',
    (scale) => {
      const chart = new HeatmapChart(mount(), {
        ...quiet,
        scale,
        showValues: true,
        data: [-4, 0, 9].map((value, i) => ({ x: `c${i}`, y: 'r', value })),
      });
      const original = globalThis.getComputedStyle.bind(globalThis);
      // What a browser computes for color-mix() cells and the relative colour of their values
      vi.stubGlobal('getComputedStyle', (element: Element) => {
        const style = original(element);
        const mixed =
          element.tagName === 'text' ? 'color(xyz-d65 161 161 161)' : 'color(srgb 0 1 1)';
        return {
          color: 'color(srgb 0 1 1)',
          getPropertyValue: (name: string) =>
            /^(fill|stop-color)$/.test(name) ? mixed : style.getPropertyValue(name),
        };
      });
      const svg = chart.toSVG();
      expect(svg).not.toContain('color(');
      const cells = parse(svg).querySelectorAll('.cyber-chart__cell');
      expect(cells).toHaveLength(3);
      cells.forEach((cell) => expect(cell.getAttribute('fill')).toBe('rgba(0, 255, 255, 1)'));
    }
  );

  it('leaves the chart on the page as it was', () => {
    const el = mount();
    const chart = new LineChart(el, { ...quiet, data });
    const before = el.outerHTML;
    chart.toSVG();
    expect(el.outerHTML).toBe(before);
  });

  it('shows the final state while the entry animation has not started or still runs', () => {
    const bar = new BarChart(mount(), { data });
    const doc = parse(bar.toSVG());
    for (const rect of doc.querySelectorAll('.cyber-chart__bar')) {
      expect(Number(rect.getAttribute('height'))).toBeGreaterThan(0);
      expect(rect.getAttribute('style') ?? '').not.toMatch(/transition:/);
    }
    const line = parse(new LineChart(mount(), { data }).toSVG());
    for (const point of line.querySelectorAll('.cyber-chart__point')) {
      expect(point.getAttribute('opacity')).toBe('1');
    }
  });

  it('throws after destroy', () => {
    const chart = new LineChart(mount(), { ...quiet, data });
    chart.destroy();
    expect(() => chart.toSVG()).toThrow('Chart not initialized');
  });
});

describe('toPNG and downloadChart', () => {
  let drawn: { source: string; size: number[] }[];
  let blob: Blob | null;

  beforeEach(() => {
    drawn = [];
    blob = new Blob(['png'], { type: 'image/png' });
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        decode = () => Promise.resolve();
      }
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: (image: { src: string }, ...size: number[]) =>
        drawn.push({ source: decodeURIComponent(image.src), size }),
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(blob));
  });

  it('draws the standalone markup at the asked scale', async () => {
    const chart = new LineChart(mount(), { ...quiet, data, width: 300, height: 200 });
    await expect(toPNG(chart, { scale: 3, background: 'black' })).resolves.toBe(blob);
    expect(drawn[0].size).toEqual([0, 0, 900, 600]);
    expect(drawn[0].source).toMatch(/^data:image\/svg\+xml,<svg/);
    expect(drawn[0].source).not.toContain('var(');
    await toPNG(chart);
    expect(drawn[1].size).toEqual([0, 0, 600, 400]);
  });

  it('paints what the page shows behind the chart, unless told otherwise', async () => {
    document.body.style.backgroundColor = 'rgb(1, 2, 3)';
    const el = mount();
    el.style.backgroundColor = 'rgba(4, 5, 6, 0.5)';
    const chart = new LineChart(el, { ...quiet, data });
    await toPNG(chart);
    const fills = (source: string) =>
      [...parse(source.replace('data:image/svg+xml,', '')).documentElement.children]
        .filter((child) => child.tagName === 'rect')
        .map((rect) => rect.getAttribute('fill'));
    const painted = fills(drawn[0].source);
    expect(painted.indexOf('rgb(1, 2, 3)')).toBeGreaterThanOrEqual(0);
    expect(painted.indexOf('rgb(1, 2, 3)')).toBeLessThan(painted.indexOf('rgba(4, 5, 6, 0.5)'));
    await toPNG(chart, { background: 'transparent' });
    expect(fills(drawn[1].source)).toEqual(['transparent']);
    await toPNG(chart, { background: 'url(https://x.test/a)' });
    expect(drawn[2].source).not.toContain('x.test');
    document.body.style.backgroundColor = '';
  });

  it('takes a colour in any CSS syntax, and nothing else', async () => {
    const chart = new LineChart(mount(), { ...quiet, data });
    await toPNG(chart, { background: 'rgb(1 2 3 / 0.5)' });
    expect(drawn.at(-1)!.source).toMatch(/<rect[^>]* fill="rgb\(1 2 3 \/ 0\.5\)"/);
    await toPNG(chart, { background: 'not a colour' });
    expect(drawn.at(-1)!.source).toMatch(/<rect[^>]* fill="none"/);
  });

  it('says so when the image is too large for the browser', async () => {
    blob = null;
    const chart = new LineChart(mount(), { ...quiet, data, width: 400, height: 300 });
    await expect(toPNG(chart, { scale: 100 })).rejects.toThrow('40000x30000');
  });

  it('names the file, and takes the format from the name', async () => {
    const files: { name: string; type: string }[] = [];
    let current: Blob;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => {
      current = file as Blob;
      return 'blob:x';
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      files.push({ name: this.download, type: current.type });
    });
    const chart = new LineChart(mount(), { ...quiet, data });
    await downloadChart(chart);
    await downloadChart(chart, 'revenue.svg');
    await downloadChart(chart, 'revenue', { format: 'svg', background: 'transparent' });
    await downloadChart(chart, 'v1.2', { format: 'png', scale: 1 });
    await downloadChart(chart, undefined, { format: 'svg' });
    expect(files).toEqual([
      { name: 'chart.png', type: 'image/png' },
      { name: 'revenue.svg', type: 'image/svg+xml' },
      { name: 'revenue.svg', type: 'image/svg+xml' },
      { name: 'v1.2.png', type: 'image/png' },
      { name: 'chart.svg', type: 'image/svg+xml' },
    ]);
  });
});
