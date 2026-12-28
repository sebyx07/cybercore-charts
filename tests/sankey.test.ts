// @vitest-environment happy-dom
/**
 * SankeyChart: ribbons and nodes, colours, labels, highlight, events, keyboard, motion and
 * edge-case data. The layout itself: sankey-layout.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SankeyChart } from '../src/charts/SankeyChart';
import { createChart } from '../src/index';

import { markup, mount, press, resetDocument, texts } from './helpers/dom';

import type {
  ChartEvent,
  SankeyChartOptions,
  SankeyData,
  SankeyLink,
  SankeyLinkEvent,
  SankeyNodeEvent,
} from '../src/types';

const quiet = { animate: false, locale: 'en-US' } as const;
const NODE = '.cyber-chart__node';
const LINK = '.cyber-chart__link';

const link = (source: string, target: string, value: number): SankeyLink => ({
  source,
  target,
  value,
});

/** Two sources, a hub, two ends, and a link past the hub */
const power: SankeyLink[] = [
  link('Solar', 'Grid', 60),
  link('Wind', 'Grid', 40),
  link('Grid', 'Homes', 70),
  link('Grid', 'Trains', 25),
  link('Wind', 'Homes', 10),
];

function draw(data: SankeyLink[] | SankeyData, options: Partial<SankeyChartOptions> = {}) {
  const el = mount();
  const chart = new SankeyChart(el, { ...quiet, data, width: 600, height: 300, ...options });
  return { el, chart };
}

const all = (el: Element, selector: string) => [...el.querySelectorAll<SVGElement>(selector)];
/** Marks in the order of the arrow keys */
const items = (el: Element) =>
  all(el, '[data-item]').sort((a, b) => Number(a.dataset.item) - Number(b.dataset.item));
const labels = (el: Element) => items(el).map((mark) => mark.getAttribute('aria-label') ?? '');
const item = (el: Element, name: string) =>
  items(el).find((mark) => mark.getAttribute('aria-label')?.startsWith(name))!;
/** The group with the name and the value of a node */
const name = (el: Element, label: string) =>
  all(el, '.cyber-chart__labels > g').find((group) => group.textContent?.startsWith(label))!;
const hover = (mark: Element) => mark.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
const paint = (mark: SVGElement) => mark.style.fill || mark.getAttribute('fill');
const opacity = (mark: Element) => Number(mark.getAttribute('fill-opacity') ?? 1);

let frames: FrameRequestCallback[] = [];
/** Time stands still between frames: a slow machine would end a move before its test looks */
let clock = 0;
const frame = (now: number) => {
  clock = now;
  frames.splice(0).forEach((run) => run(now));
};

beforeEach(() => {
  resetDocument();
  frames = [];
  clock = 1000;
  vi.stubGlobal('performance', { now: () => clock });
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('drawing', () => {
  it('draws a bar per node and a ribbon per link', () => {
    const { el } = draw(power);
    expect(all(el, NODE)).toHaveLength(5);
    expect(all(el, LINK)).toHaveLength(5);
  });

  it('is what createChart("sankey") returns, and says what it shows', () => {
    const el = mount();
    expect(createChart('sankey', el, { ...quiet, data: power })).toBeInstanceOf(SankeyChart);
    expect(el.querySelector('desc')?.textContent).toBe(
      '5 links between 5 nodes. Largest: Grid to Homes (70).'
    );
  });

  it('names and colours the nodes that the data lists, and adds the ones only links name', () => {
    const { el } = draw({
      nodes: [{ id: 'g', label: 'Grid', color: '#123456' }, { id: 'unused' }],
      links: [link('Solar', 'g', 5)],
    });
    expect(texts(el, '.cyber-chart__node-label').sort()).toEqual(['Grid', 'Solar']);
    expect(all(el, NODE).map(paint)).toContain('#123456');
  });

  it('keeps the colour of a node when others leave', () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({ id }));
    const color = (el: Element) => paint(item(el, 'c:'));
    const { el, chart } = draw({ nodes, links: [link('a', 'b', 1), link('b', 'c', 1)] });
    const before = color(el);
    chart.update({ nodes, links: [link('a', 'c', 1)] });
    expect(color(el)).toBe(before);
  });

  it('draws a ribbon for each of several links between the same nodes', () => {
    const { el } = draw([link('a', 'b', 1), link('a', 'b', 2)]);
    expect(all(el, LINK)).toHaveLength(2);
    expect(labels(el)[0]).toBe('a: 3 out to 2');
  });

  it('runs top to bottom on request', () => {
    const across = (el: Element) => {
      const start = (id: string) =>
        /^M([\d.]+) ([\d.]+)/
          .exec(item(el, `${id}:`).getAttribute('d')!)!
          .slice(1)
          .map(Number);
      return [start('Solar'), start('Homes')];
    };
    const [[x1], [x2]] = across(draw(power).el);
    expect(x2).toBeGreaterThan(x1 + 300);
    const [[, y1], [, y2]] = across(draw(power, { orientation: 'vertical' }).el);
    expect(y2).toBeGreaterThan(y1 + 150);
  });
});

describe('colours', () => {
  const stops = (el: Element, mark: SVGElement) => {
    const id = /url\(["']?#(.+?)["']?\)/.exec(paint(mark) ?? '')?.[1];
    return all(el, `[id="${id}"] stop`).map((stop) => stop.style.getPropertyValue('stop-color'));
  };

  it('run from the source to the target of a link', () => {
    const { el } = draw(power);
    const ends = ['Solar:', 'Grid:'].map((name) => paint(item(el, name)));
    expect(stops(el, item(el, 'Solar to Grid'))).toEqual(ends);
  });

  it('run the other way on a link that returns, from right to left', () => {
    const { el } = draw([link('a', 'b', 5), link('b', 'a', 1)]);
    const ends = ['a:', 'b:'].map((name) => paint(item(el, name)));
    expect(stops(el, item(el, 'b to a'))).toEqual(ends);
  });

  it.each(['source', 'target'] as const)('can be the one of the %s', (linkColor) => {
    const { el } = draw(power, { linkColor });
    const end = linkColor === 'source' ? 'Solar:' : 'Grid:';
    expect(paint(item(el, 'Solar to Grid'))).toBe(paint(item(el, end)));
    expect(el.querySelector('linearGradient')).toBeNull();
  });

  it('can be set per link, and never load a resource', () => {
    const { el } = draw([
      { ...link('a', 'b', 1), color: '#abcdef' },
      { ...link('a', 'c', 1), theme: 'green' },
      { ...link('a', 'd', 1), color: 'url(https://evil.example/x)' },
    ]);
    expect(paint(item(el, 'a to b'))).toBe('#abcdef');
    expect(paint(item(el, 'a to c'))).toContain('--cyber-green-500');
    expect(markup(el)).not.toContain('evil');
  });

  it('make one gradient per pair, and no id that another chart has', () => {
    const many = Array.from({ length: 40 }, (_, i) => link(`s${i}`, `t${i % 5}`, 1));
    const ids = [draw(many), draw(many)].map(({ el }) => all(el, '[id]').map(({ id }) => id));
    expect(ids[0].filter((id) => id.includes('-link-')).length).toBeLessThanOrEqual(36);
    expect(ids[0].filter((id) => ids[1].includes(id))).toEqual([]);
  });
});

describe('labels', () => {
  it('have the name and the value, without the words for a screen reader', () => {
    const { el } = draw(power, { formatValue: (value) => `${value} MW` });
    expect(texts(el, '.cyber-chart__node-label')).toContain('Trains');
    expect(texts(el, '.cyber-chart__node-value')).toContain('25 MW');
    expect(el.querySelector('.cyber-chart__labels')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('leave out the values, or all', () => {
    const names = draw(power, { showValues: false }).el;
    expect(all(names, '.cyber-chart__labels text')).toHaveLength(5);
    expect(all(draw(power, { showLabels: false }).el, 'text')).toHaveLength(0);
  });

  it('stand beside the flow on a wide chart and over it on a narrow one', () => {
    const firstBar = (width: number, options: Partial<SankeyChartOptions> = {}) =>
      Number(
        /^M([\d.]+)/.exec(
          item(draw(power, { width, ...options }).el, 'Solar:').getAttribute('d')!
        )![1]
      );
    expect(firstBar(800)).toBeGreaterThan(40);
    expect(firstBar(280)).toBe(12);
    expect(firstBar(800, { labelPosition: 'inside' })).toBe(12);
    expect(firstBar(280, { labelPosition: 'outside' })).toBeGreaterThan(40);
  });

  it('shorten a long name instead of running into the next column', () => {
    const long = 'A name that is much longer than its column';
    const { el } = draw([link(long, 'b', 1), link('b', 'c', 1)], { width: 320 });
    const shown = texts(el, '.cyber-chart__node-label').find((text) => text.startsWith('A name'));
    expect(shown).toMatch(/…$/);
    expect(labels(el)[0]).toContain(long);
  });

  it('go by the measured width where the browser has one', () => {
    const chain = [link('abcdefghijkl', 'b', 1), link('b', 'c', 1)];
    const shown = () =>
      texts(draw(chain, { width: 320 }).el, '.cyber-chart__node-label').find((text) =>
        text.startsWith('abc')
      );
    expect(shown()).toBe('abcdefghijkl');
    // Twice as wide as the estimate, such as Chinese
    vi.spyOn(SVGTextElement.prototype, 'getComputedTextLength').mockImplementation(function (
      this: SVGTextElement
    ) {
      return (this.textContent?.length ?? 0) * 14.4;
    });
    expect(shown()).toBe('abcdef…');
  });
});

describe('interaction', () => {
  it('lights up the way through a node and dims the rest', () => {
    const { el } = draw(power);
    hover(item(el, 'Trains:'));
    const lit = (selector: string) =>
      all(el, selector)
        .filter((mark) => opacity(mark) > 0.5)
        .map((mark) => mark.getAttribute('aria-label')?.split(':')[0]);
    expect(lit(LINK)).toEqual(['Solar to Grid', 'Wind to Grid', 'Grid to Trains']);
    expect(lit(NODE)).toEqual(['Solar', 'Grid', 'Wind', 'Trains']);
    el.querySelector('svg')?.dispatchEvent(new MouseEvent('mouseleave'));
    expect(new Set(all(el, NODE).map(opacity))).toEqual(new Set([1]));
    expect(new Set(all(el, LINK).map(opacity)).size).toBe(1);
  });

  it('lights up what comes before and after a link', () => {
    const { el } = draw(power);
    hover(item(el, 'Grid to Homes'));
    const dim = all(el, LINK).filter((mark) => opacity(mark) < 0.3);
    expect(dim.map((mark) => mark.getAttribute('aria-label')?.split(':')[0])).toEqual([
      'Grid to Trains',
      'Wind to Homes',
    ]);
  });

  it('does not follow the ways back of a cycle', () => {
    const { el } = draw([link('a', 'b', 9), link('b', 'c', 9), link('c', 'a', 1), link('a', 'd', 2)]); // prettier-ignore
    hover(item(el, 'c:'));
    expect(opacity(item(el, 'c to a'))).toBeGreaterThan(0.5);
    expect(opacity(item(el, 'a to d'))).toBeLessThan(0.3);
  });

  it('tells what was hovered and clicked, with the data it came from', () => {
    const grid = { id: 'Grid', meta: { region: 'north' } };
    const { el, chart } = draw({ nodes: [grid], links: power });
    const nodes: Array<ChartEvent<SankeyNodeEvent>> = [];
    const links: Array<ChartEvent<SankeyLinkEvent>> = [];
    chart.on<SankeyNodeEvent>('pointHover', (event) => nodes.push(event));
    chart.on<SankeyNodeEvent>('pointClick', (event) => nodes.push(event));
    chart.on<SankeyLinkEvent>('segmentHover', (event) => links.push(event));
    chart.on<SankeyLinkEvent>('segmentClick', (event) => links.push(event));

    item(el, 'Grid:').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(nodes.map(({ type }) => type)).toEqual(['pointClick', 'pointHover']);
    expect(nodes[0].data).toEqual({ node: grid, incoming: 100, outgoing: 95 });

    hover(item(el, 'Wind to Homes'));
    press(item(el, 'Wind to Homes'), 'Enter');
    expect(links.map(({ type }) => type)).toEqual(['segmentHover', 'segmentClick']);
    expect(links[1].data).toEqual({
      link: power[4],
      source: { id: 'Wind' },
      target: { id: 'Homes' },
    });
    expect(links[1].data.link).toBe(power[4]);
  });

  describe('beside a thin ribbon', () => {
    const thin = [1, 2, 3].map((value) => link('A', 'B', value));
    const areas = (el: Element) => all(el, '.cyber-chart__hits path');

    it('is under all ribbons, so none takes the pointer from another that is drawn there', () => {
      const { el, chart } = draw([thin[0], link('A', 'B', 10_000), ...thin.slice(1)]);
      const ribbons = all(el, LINK);
      const taken = ribbons.map((ribbon) => ribbon.getAttribute('pointer-events'));
      expect(taken).toEqual(['fill', 'all', 'fill', 'fill']);
      expect(ribbons[1].getAttribute('stroke-width')).toBe('1');
      expect(areas(el)).toHaveLength(3);
      expect(all(el, `.cyber-chart__hits path, ${LINK}`).slice(3)).toEqual(ribbons);
      chart.setOptions({ data: [link('A', 'B', 1)] });
      expect(areas(el)).toHaveLength(0);
    });

    it('stands for the ribbon it follows: pointer, click, and the arrow keys from there', () => {
      const { el, chart } = draw([link('A', 'B', 10_000), ...thin]);
      const heard: unknown[] = [];
      for (const type of ['segmentHover', 'segmentClick'] as const) {
        chart.on<SankeyLinkEvent>(type, ({ data }) => heard.push(type, data.link));
      }
      const area = areas(el)[1];
      expect(area.getAttribute('d')).toBe(all(el, LINK)[2].getAttribute('d'));
      hover(area);
      area.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(heard).toEqual(['segmentHover', thin[1], 'segmentClick', thin[1]]);
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      area.dispatchEvent(down);
      // Or the browser moves the focus on, to the chart
      expect(down.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(all(el, LINK)[2]);
      press(document.activeElement!, 'ArrowRight');
      expect(document.activeElement?.getAttribute('aria-label')).toContain('A to B: 3');
      expect(all(el, '.cyber-chart__hits [tabindex]')).toHaveLength(0);
    });
  });

  it('shows value and share in the tooltip, or what the formatter returns', () => {
    const tooltip = () => document.querySelector('[role="tooltip"]')?.textContent;
    hover(item(draw(power).el, 'Grid to Homes'));
    expect(tooltip()).toContain('Grid → Homes');
    expect(tooltip()).toContain('73.7% of Grid');
    resetDocument();
    const formatter = vi.fn(() => 'mine');
    hover(item(draw(power, { tooltip: { formatter } }).el, 'Grid to Homes'));
    expect(tooltip()).toBe('mine');
    expect(formatter).toHaveBeenCalledWith(
      expect.objectContaining({ x: 'Grid → Homes', y: 70, label: 'Grid → Homes' })
    );
  });
});

describe('accessibility', () => {
  it('walks from a node to its links and on to the next node, in reading order', () => {
    const { el } = draw(power);
    const order = labels(el);
    expect(order).toHaveLength(10);
    expect(order).toContain('Grid: 100 in from 2, 95 out to 2');
    expect(order).toContain('Wind to Homes: 10, 20% of Wind');
    const at = (name: string) => order.findIndex((label) => label.startsWith(name));
    expect(at('Solar to Grid')).toBe(at('Solar:') + 1);
    expect(at('Grid:')).toBeGreaterThan(Math.max(at('Solar:'), at('Wind:')));
    expect(at('Homes:')).toBeGreaterThan(at('Grid to Trains'));

    const stops = items(el).filter((mark) => mark.getAttribute('tabindex') === '0');
    expect(stops).toEqual([items(el)[0]]);
    items(el)[0].dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    press(items(el)[0], 'ArrowRight');
    expect(items(el)[1].getAttribute('tabindex')).toBe('0');
  });

  it('lists every link in the data table', () => {
    const { el } = draw({ nodes: [{ id: 'Solar', label: 'Sun' }], links: power });
    const rows = [...el.querySelectorAll('tbody tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent)
    );
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual(['Sun', 'Grid', '60']);
  });

  it('writes names as text', () => {
    const { el } = draw([link('<img src=x onerror=alert(1)>', 'b', 1)]);
    hover(items(el)[0]);
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('focus', () => {
  it.each([
    ['come in another order', [5, 3], 'A to B: 5'],
    ['get another before them', [9, 3, 5], 'A to B: 5'],
    ['are joined by one of the same value', [5, 5, 3], 'A to B: 5'],
    ['all have new values', [4, 6], 'A to B: 6'],
  ])('stays on one of several links between two nodes when they %s', (_, values, label) => {
    const { el, chart } = draw([link('A', 'B', 3), link('A', 'B', 5)]);
    item(el, 'A to B: 5').focus();
    chart.update([link('new', 'B', 1), ...values.map((value) => link('A', 'B', value))]);
    expect(document.activeElement?.getAttribute('aria-label')).toContain(label);
    const clicked: number[] = [];
    chart.on<SankeyLinkEvent>('segmentClick', ({ data }) => clicked.push(data.link.value));
    press(document.activeElement!, 'Enter');
    expect(clicked).toEqual([Number(label.slice(-1))]);
  });

  it.each(['Wind:', 'Grid:', 'Wind to Homes'])('stays on %s when all values change', (label) => {
    const { el, chart } = draw(power);
    item(el, label).focus();
    // Twice as much of everything, and a node that comes first in the reading order
    chart.update([
      link('Coal', 'Grid', 900),
      ...power.map(({ source, target, value }) => link(source, target, value * 2)),
    ]);
    expect(document.activeElement).toBe(item(el, label));
  });
});

describe('motion', () => {
  const moving = { animate: true, animation: { duration: 100, easing: 'linear' } } as const;
  const shape = (el: Element, name: string) => item(el, name).getAttribute('d')!;

  it('lets the flow in column by column', () => {
    const { el } = draw(power, moving);
    const delay = (name: string) => parseFloat(item(el, name).style.transitionDelay);
    expect(item(el, 'Solar to Grid').style.opacity).toBe('0');
    frame(performance.now());
    expect(delay('Grid:')).toBeGreaterThan(delay('Solar:'));
    expect(delay('Grid to Homes')).toBe(delay('Grid:'));
    expect(item(el, 'Solar to Grid').style.opacity).toBe('1');
  });

  it('moves what stays to its new place, and ends there', () => {
    const { el, chart } = draw(power, moving);
    frame(performance.now());
    const before = shape(el, 'Solar to Grid');
    const next = [link('Solar', 'Grid', 5), ...power.slice(1), link('Coal', 'Grid', 30)];
    chart.update(next);
    expect(shape(el, 'Solar to Grid')).toBe(before);
    expect(item(el, 'Coal to Grid').style.opacity).toBe('0');
    const start = performance.now();
    frame(start + 50);
    const half = shape(el, 'Solar to Grid');
    frame(start + 500);
    const end = shape(el, 'Solar to Grid');
    expect(new Set([before, half, end]).size).toBe(3);
    expect(end).toBe(shape(draw(next).el, 'Solar to Grid'));
    expect(frames).toHaveLength(0);
  });

  it('lets the flow in at the first size of a responsive chart, instead of moving it there', () => {
    let resize = (_width: number, _height: number) => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(report: (entries: unknown[]) => void) {
          resize = (width, height) => report([{ contentRect: { width, height } }]);
        }
        observe() {}
        disconnect() {}
      }
    );
    const { el } = draw(power, { ...moving, responsive: true });
    // The browser runs frames before it reports sizes
    frame(performance.now());
    resize(900, 400);
    expect(el.querySelector('svg')?.getAttribute('width')).toBe('900');
    expect(item(el, 'Solar to Grid').style.transform).toBe('scaleX(0)');
  });

  it('lets new data in the same way while nothing has been shown yet', () => {
    const { el, chart } = draw(power, moving);
    chart.update(power.slice(1));
    expect(item(el, 'Wind to Grid').style.transform).toBe('scaleX(0)');
  });

  it('goes on from where the flow is when more data arrives on the way', () => {
    const { el, chart } = draw(power, moving);
    frame(performance.now());
    chart.update([link('Solar', 'Grid', 5), ...power.slice(1)]);
    frame(performance.now() + 50);
    const names = ['Solar:', 'Grid:', 'Solar to Grid', 'Grid to Homes'];
    const half = names.map((name) => shape(el, name));
    const place = name(el, 'Grid').getAttribute('transform');
    chart.update([...power.slice(0, 2), link('Grid', 'Homes', 20), ...power.slice(3)]);
    expect(names.map((name) => shape(el, name))).toEqual(half);
    expect(name(el, 'Grid').getAttribute('transform')).toBe(place);
  });

  it('ends a move on time, whatever other options change on the way', () => {
    const { el, chart } = draw(power, moving);
    frame(performance.now());
    const next = [link('Solar', 'Grid', 5), ...power.slice(1)];
    const start = performance.now();
    chart.update(next);
    frame(start + 50);
    const half = shape(el, 'Solar to Grid');
    // Such as a formatter written inline in React, which is new on every render
    chart.setOptions({ formatValue: (value) => `${value} MW` });
    expect(shape(el, 'Solar to Grid')).toBe(half);
    frame(start + 200);
    expect(shape(el, 'Solar to Grid')).toBe(shape(draw(next).el, 'Solar to Grid'));
    expect(frames).toHaveLength(0);
  });

  it('moves the name of a node along with it, and never hides it', () => {
    const { el, chart } = draw(power, moving);
    frame(performance.now());
    chart.update([link('Solar', 'Grid', 5), ...power.slice(1), link('Coal', 'Grid', 30)]);
    expect(name(el, 'Grid').style.opacity).not.toBe('0');
    expect(name(el, 'Coal').style.opacity).toBe('0');
  });

  it('lets an entry go on when data arrives before it has ended', () => {
    const { el, chart } = draw(power, moving);
    frame(performance.now());
    // What a browser would say in the middle of it
    vi.stubGlobal('getComputedStyle', () => ({ opacity: '0.4', transform: 'matrix(0.3, 0, 0, 1, 0, 0)' })); // prettier-ignore
    chart.update([link('Solar', 'Grid', 5), ...power.slice(1)]);
    const { style } = item(el, 'Solar to Grid');
    expect([style.opacity, style.transform]).toEqual(['0.4', 'matrix(0.3, 0, 0, 1, 0, 0)']);
    expect(style.transformOrigin).toBe('left center');
    expect(name(el, 'Grid').style.opacity).toBe('0.4');
    frame(performance.now());
    expect([style.opacity, style.transform]).toEqual(['1', 'scaleX(1)']);
  });

  it('ends a move at the next frame when motion is no longer wanted', () => {
    const { el, chart } = draw(power, moving);
    frame(performance.now());
    const next = [link('Solar', 'Grid', 5), ...power.slice(1)];
    chart.update(next);
    frame(performance.now() + 20);
    document.documentElement.setAttribute('data-motion', 'reduce');
    frame(performance.now() + 20);
    expect(shape(el, 'Solar to Grid')).toBe(shape(draw(next).el, 'Solar to Grid'));
    expect(frames).toHaveLength(0);
  });

  it('exports the end of a transition, and stops it on destroy', () => {
    const { el, chart } = draw(power, moving);
    const next = [link('Solar', 'Grid', 5), ...power.slice(1)];
    chart.update(next);
    const end = shape(draw(next).el, 'Solar to Grid');
    expect(chart.toSVG()).toContain(end);
    chart.update(power);
    chart.destroy();
    expect(frames).toHaveLength(0);
    expect(el.childElementCount).toBe(0);
  });

  describe('of the lights', () => {
    const offsets = (el: Element) =>
      all(el, '.cyber-chart__light path').map((path) => path.getAttribute('stroke-dashoffset'));
    const lit = () => draw(power, { ...moving, animateFlow: true });

    it('goes along the links until motion is no longer wanted', () => {
      const { el } = lit();
      const start = performance.now();
      frame(start);
      const first = offsets(el);
      expect(first.length).toBeGreaterThanOrEqual(power.length);
      frame(start + 400);
      expect(offsets(el)).not.toEqual(first);
      hover(item(el, 'Wind to Homes'));
      const dark = all(el, '.cyber-chart__light').filter(
        (light) => light.firstElementChild?.getAttribute('opacity') === '0'
      );
      expect(dark).toHaveLength(4);
      document.documentElement.setAttribute('data-motion', 'reduce');
      frame(start + 500);
      expect(offsets(el)).toEqual([]);
      expect(frames).toHaveLength(0);
    });

    it('goes on through new options and new data', () => {
      const { el, chart } = lit();
      const start = performance.now();
      frame(start);
      frame(start + 400);
      const before = offsets(el);
      chart.setOptions({ formatValue: (value) => `${value} MW` });
      expect(offsets(el)).toEqual(before);
      frame(start + 450);
      chart.update([link('Solar', 'Grid', 61), ...power.slice(1)]);
      expect(offsets(el)).not.toEqual(before);
      expect(offsets(el)).not.toEqual(offsets(lit().el));
      expect(el.querySelector<SVGElement>('.cyber-chart__lights')?.style.opacity).not.toBe('0');
    });

    it('waits while the pointer is over the chart or the focus is in it', () => {
      const { el } = lit();
      const start = performance.now();
      frame(start);
      frame(start + 100);
      const before = offsets(el);
      const inside = vi.spyOn(el.querySelector('svg')!, 'matches').mockReturnValue(true);
      frame(start + 200);
      frame(start + 5000);
      expect(offsets(el)).toEqual(before);
      expect(inside).toHaveBeenCalledWith(':hover, :focus-within');
      inside.mockReturnValue(false);
      frame(start + 5010);
      const after = offsets(el).map((offset, i) => Number(before[i]) - Number(offset));
      // From where it stood: ten milliseconds further, not five seconds
      after.forEach((moved) => expect((moved + 120) % 120).toBeLessThan(2));
      expect(after.some((moved) => moved !== 0)).toBe(true);
    });
  });

  it('draws the end state at once and no lights under reduced motion or without animation', () => {
    document.documentElement.setAttribute('data-motion', 'reduce');
    for (const animate of [true, false]) {
      const { el, chart } = draw(power, { animate, animateFlow: true });
      chart.update([...power, link('Coal', 'Grid', 3)]);
      expect(el.querySelector('.cyber-chart__lights')).toBeNull();
      expect(item(el, 'Coal to Grid').style.opacity).toBe('');
      expect(frames).toHaveLength(0);
      document.documentElement.removeAttribute('data-motion');
    }
  });

  it('gives a graph of a thousand links no more lights than a browser can paint', () => {
    const many = Array.from({ length: 1000 }, (_, i) => link(`s${i % 40}`, `t${i % 37}`, 1 + i));
    const { el } = draw(many, { animate: true, animateFlow: true });
    expect(all(el, '.cyber-chart__light path').length).toBeLessThanOrEqual(150);
  });
});

describe('data without a place on the chart', () => {
  const bad = (value: unknown) => ({ source: 'a', target: 'b', value }) as SankeyLink;

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['an empty array', []],
    ['an empty object', {}],
    ['no links', { nodes: [{ id: 'a' }], links: [] }],
    ['null lists', { nodes: null, links: null }],
    ['values that are no size', [0, -3, NaN, Infinity, null, '12', undefined].map(bad)],
    ['links without ends', [{ source: 'a', value: 1 }, { target: 'b', value: 1 }, null]],
  ])('draws nothing for %s', (_name, data) => {
    const { el, chart } = draw(data as SankeyLink[]);
    expect(items(el)).toHaveLength(0);
    expect(el.querySelector('desc')?.textContent).toBe('No data');
    chart.update(power);
    expect(items(el)).toHaveLength(10);
    chart.update(data as SankeyLink[]);
    expect(items(el)).toHaveLength(0);
    expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
  });

  it.each<[string, SankeyLink[] | SankeyData]>([
    ['one link', [link('a', 'b', 1)]],
    ['one node with a link to itself', [link('a', 'a', 4)]],
    ['a cycle', [link('a', 'b', 2), link('b', 'c', 2), link('c', 'a', 2)]],
    ['two nodes that feed each other', [link('a', 'b', 2), link('b', 'a', 2)]],
    ['parts that are apart', [link('a', 'b', 2), link('c', 'd', 3), link('e', 'e', 1)]],
    ['a node twice', { nodes: [{ id: 'a' }, { id: 'a', label: 'A' }], links: [link('a', 'b', 1)] }],
    ['numbers as ids', [{ source: 1, target: 2, value: 3 }] as unknown as SankeyLink[]],
    ['values far apart', [link('a', 'b', 1e299), link('b', 'c', 1e-299), link('b', 'd', 1e299)]],
    ['a chain', Array.from({ length: 300 }, (_, i) => link(`n${i}`, `n${i + 1}`, 1 + (i % 9)))],
  ])('draws %s without NaN in the markup', (_name, data) => {
    for (const options of [
      {},
      { orientation: 'vertical' },
      { width: 30, height: 30 },
      { nodeWidth: NaN, nodePadding: -5, iterations: Infinity },
      { nodeWidth: Infinity, nodePadding: Infinity },
      { nodePadding: Number.MAX_VALUE },
    ] as const) {
      const { el } = draw(data, options);
      const links = Array.isArray(data) ? data : data.links;
      expect(all(el, LINK)).toHaveLength(links.length);
      expect(markup(el)).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('is let go by a destroyed chart, with everything made from it', () => {
    const { chart } = draw(power);
    const held = () => (chart as unknown as { plan: { nodes: unknown[] } }).plan.nodes;
    expect(held()).toHaveLength(5);
    chart.destroy();
    expect(held()).toHaveLength(0);
  });

  it('leaves the data as it was', () => {
    const data = { nodes: [{ id: 'Homes' }], links: power };
    const before = structuredClone(data);
    draw(data).chart.setOptions({ align: 'left', data });
    expect(data).toEqual(before);
  });
});

describe('options', () => {
  it('change on a drawn chart', () => {
    const { el, chart } = draw(power);
    chart.setOptions({ showLabels: false, linkColor: 'source', nodeWidth: 4 });
    expect(all(el, 'text')).toHaveLength(0);
    expect(el.querySelector('linearGradient')).toBeNull();
    chart.setOptions({ showLabels: true, linkColor: undefined, data: power.slice(0, 2) });
    expect(all(el, LINK)).toHaveLength(2);
    expect(el.querySelector('linearGradient')).not.toBeNull();
  });

  it('keeps focus and highlight when the size changes', () => {
    const { el, chart } = draw(power);
    item(el, 'Trains:').focus();
    chart.resize(500, 260);
    expect(document.activeElement).toBe(item(el, 'Trains:'));
    expect(opacity(item(el, 'Grid to Homes'))).toBeLessThan(0.3);
  });
});
