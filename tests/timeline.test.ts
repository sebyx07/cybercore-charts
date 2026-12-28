// @vitest-environment happy-dom
/**
 * TimelineChart: moments on the axis, rows, running items, milestones, labels, keyboard, events
 * and edge-case data.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TimelineChart } from '../src/charts/TimelineChart';
import { createChart } from '../src/index';
import { textWidth } from '../src/utils/format';

import { markup, mount, press, resetDocument, texts as rawTexts } from './helpers/dom';

import type {
  ChartEvent,
  TimelineChartOptions,
  TimelineItem,
  TimelineLane,
  TimelineTime,
} from '../src/types';

// Bars start at 0 and end at 100 on a plot of 600 pixels, unless a test says otherwise
const quiet = { animate: false, locale: 'en-US', width: 700, height: 300 } as const;
const PLAIN = { padding: { left: 80, right: 20 } } as const;
const BAR = '.cyber-chart__bar';

const at = (hour: number, minute = 0) => new Date(2026, 2, 12, hour, minute);
const lane = (label: string, ...items: TimelineItem[]): TimelineLane => ({ label, items });

const incidents: TimelineLane[] = [
  lane(
    'API',
    { label: 'Errors', status: 'sev1', start: at(9), end: at(10, 30) },
    { label: 'Lag', status: 'sev2', start: at(10), end: at(12) },
    { label: 'v2', start: at(8), end: at(8) }
  ),
  lane('Idle'),
  lane('Edge', { label: 'Loss', status: 'sev1', start: at(11) }),
];

function draw(data: TimelineLane[], options: Partial<TimelineChartOptions> = {}) {
  const el = mount(700, 300);
  const chart = new TimelineChart(el, { ...quiet, data, ...options });
  return { el, chart };
}

const bars = (el: ParentNode) => [...el.querySelectorAll<SVGElement>(BAR)];
/** Dates are written with narrow and thin spaces */
const plain = (text: string | null | undefined) => (text ?? '').replace(/\s/g, ' ');
const texts = (el: ParentNode, selector: string) => rawTexts(el, selector).map(plain);
const labels = (el: ParentNode) => bars(el).map((bar) => plain(bar.getAttribute('aria-label')));
const described = (el: ParentNode) => plain(el.querySelector('desc')?.textContent);
const tooltip = () => plain(document.querySelector('[role="tooltip"]')?.textContent);
const ticks = (el: ParentNode) => texts(el, '.cyber-chart__tick-label');

/** Left, right, top and bottom of a bar */
function boxOf(bar: Element) {
  const d = bar.getAttribute('d') ?? '';
  let [x, y] = [0, 0];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [, command, rest] of d.matchAll(/([MHVLl])([^MHVLlZ]*)/g)) {
    const [a, b] = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (command === 'l') {
      [x, y] = [x + a, y + b];
    } else {
      x = command === 'V' ? x : a;
      y = command === 'V' ? a : command === 'H' ? y : b;
    }
    xs.push(x);
    ys.push(y);
  }
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

const paintOf = (el: Element | null | undefined, property = 'fill') =>
  (el as SVGElement | null)?.style.getPropertyValue(property) || el?.getAttribute(property);

beforeEach(() => {
  resetDocument();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the axis', () => {
  it('runs from the first start to the last end', () => {
    const { el } = draw([lane('a', { start: 0, end: 50 }), lane('b', { start: 25, end: 100 })], {
      ...PLAIN,
    });
    const [a, b] = bars(el).map(boxOf);
    // A hairline is left free after each bar
    expect([a.left, a.right]).toEqual([0, 299]);
    expect([b.left, b.right]).toEqual([150, 599]);
    expect(ticks(el)).toEqual(['0', '20', '40', '60', '80', '100']);
  });

  it('takes the same moments as dates, text and timestamps', () => {
    const forms: Array<(date: Date) => TimelineTime> = [
      (date) => date,
      (date) => date.toISOString(),
      (date) => date.getTime(),
    ];
    const [dates, text, stamps] = forms.map((form) => {
      const { el } = draw([lane('a', { start: form(at(9)), end: form(at(12)) })]);
      return [labels(el), ticks(el), boxOf(bars(el)[0])];
    });
    expect(text).toEqual(dates);
    expect(stamps).toEqual(dates);
    expect(dates[1]).toContain('10:00 AM');
  });

  it('is linear for small numbers, with a unit, or as `xAxis.scale` says', () => {
    const data = [lane('query', { start: 20, end: 140 })];
    const { el, chart } = draw(data, { formatValue: (value) => `${value} ms` });
    expect(labels(el)).toEqual(['query: 20 ms – 140 ms, 120 ms']);
    expect(ticks(el)).toContain('100 ms');

    chart.setOptions({ xAxis: { scale: 'time' } });
    expect(labels(el)[0]).toContain('1970');
    const large = draw([lane('a', { start: 2e12, end: 3e12 })], { xAxis: { scale: 'linear' } });
    expect(labels(large.el)[0]).toContain('2,000,000,000,000');
  });

  it('cuts items off at a fixed range and leaves out what is not on it', () => {
    const { el } = draw(
      [
        lane(
          'a',
          { label: 'before', start: at(1), end: at(5) },
          { label: 'touches', start: at(5), end: at(6) },
          { label: 'around', start: at(4), end: at(20) },
          { label: 'edge', start: at(6), end: at(6) },
          { label: 'after', start: at(19), end: at(20) }
        ),
      ],
      { ...PLAIN, xAxis: { min: '2026-03-12T06:00', max: at(18) } }
    );
    expect(labels(el).map((label) => label?.split(', ')[0])).toEqual(['a: around', 'a: edge']);
    const around = boxOf(bars(el)[0]);
    expect([around.left, around.right]).toEqual([0, 599]);
    // Points say that it goes on in both directions
    expect(bars(el)[0].getAttribute('d')?.match(/L/g)).toHaveLength(3);
    // The table still has everything
    expect(el.querySelectorAll('tbody tr')).toHaveLength(5);
  });

  it('writes hourly ticks once when the clocks skip an hour', () => {
    vi.stubEnv('TZ', 'Europe/Berlin');
    const { el } = draw(
      [lane('a', { start: new Date(2026, 2, 29, 0), end: new Date(2026, 2, 29, 6) })],
      { xAxis: { ticks: 6 }, locale: 'en-GB' }
    );
    // The day stands in the place of midnight
    expect(ticks(el)).toEqual(['29 Mar 2026', '01:00', '03:00', '04:00', '05:00', '06:00']);
  });

  it('says which day it is when all ticks are hours', () => {
    expect(ticks(draw(incidents).el)).toContain('Mar 12, 2026');
    const { el } = draw([lane('a', { start: '2026-03-02', end: '2026-03-09' })]);
    expect(ticks(el)).not.toContain('Mar 2, 2026');
  });

  it('can be hidden in parts, named and formatted', () => {
    const { el, chart } = draw(incidents, { xAxis: { label: 'Local time' } });
    expect(texts(el, '.cyber-chart__axis-label')).toEqual(['Local time']);
    chart.setOptions({ xAxis: { formatLabel: (value) => `h${(value as Date).getHours()}` } });
    expect(ticks(el)).toContain('h10');
    chart.setOptions({ xAxis: { showGrid: false, showLabels: false } });
    expect(ticks(el)).toEqual([]);
    expect(el.querySelector('.cyber-chart__grid-line')).toBeNull();
    chart.setOptions({ xAxis: { show: false } });
    expect(el.querySelector('.cyber-chart__axis-line')).toBeNull();
  });
});

describe('rows', () => {
  it('stack what overlaps, and nothing else', () => {
    const { el } = draw([
      lane('a', { start: 0, end: 5 }, { start: 3, end: 8 }, { start: 5, end: 9 }),
    ]);
    const [first, second, third] = bars(el).map(boxOf);
    expect(first.top).toBe(third.top);
    expect(second.top).toBeGreaterThanOrEqual(first.bottom);
  });

  it.each<[string, TimelineItem[], Partial<TimelineChartOptions>]>([
    [
      'last a moment of a long axis',
      [
        { start: 5, end: 6 },
        { start: 5, end: 7 },
      ],
      {},
    ],
    ['start at `now`', [{ start: 9 }, { start: 9 }], { now: 9 }],
  ])('keep items apart that %s', (_name, items, options) => {
    const { el } = draw([lane('a', ...items), lane('b', { start: 0, end: 1e10 })], options);
    const [first, second] = bars(el).map(boxOf);
    expect(second.top).toBeGreaterThanOrEqual(first.bottom);
  });

  it('take items that only touch, also where their widths are rounded up', () => {
    const meet = 87 / 7;
    const items = [
      { start: 9 / 7, end: meet },
      { start: meet, end: 100 },
    ];
    const { el } = draw([lane('a', ...items)], { ...PLAIN, xAxis: { min: 0, max: 100 } });
    const [first, second] = bars(el).map(boxOf);
    expect(second.top).toBe(first.top);
  });

  it('keep milestones clear of each other and of bars', () => {
    const { el } = draw([
      lane('a', { start: 0, end: 100 }, { start: 50, end: 50 }, { start: 50.5, end: 50.5 }),
    ]);
    const tops = bars(el).map((bar) => boxOf(bar).top);
    expect(new Set(tops).size).toBe(3);
  });

  it('get a height of at most `barHeight`, less when the chart is low', () => {
    const heights = (options: Partial<TimelineChartOptions>) => {
      const { top, bottom } = boxOf(bars(draw(incidents, options).el)[1]);
      return bottom - top;
    };
    expect(heights({ barHeight: 30 })).toBeCloseTo(30);
    expect(heights({ barHeight: 30, height: 120 })).toBeLessThan(15);
    expect(heights({ barHeight: 30, height: 120 })).toBeGreaterThan(0);
  });

  it('stay inside the plot, lane under lane', () => {
    const { el } = draw(incidents, { legend: { show: false } });
    const [milestone, errors, lag, loss] = bars(el).map(boxOf);
    expect(milestone.top).toBeGreaterThan(0);
    expect(loss.top).toBeGreaterThan(Math.max(errors.bottom, lag.bottom));
    expect(loss.bottom).toBeLessThan(300 - 60);
  });
});

describe('lane names', () => {
  it('stand beside the lanes, or above them on a narrow chart', () => {
    const place = (width: number) => {
      const { el } = draw(incidents, { width });
      const names = [...el.querySelectorAll('.cyber-chart__lane-label')];
      expect(names.map((name) => name.textContent)).toEqual(['API', 'Idle', 'Edge']);
      return Number(names[0].getAttribute('x'));
    };
    expect(place(700)).toBeLessThan(0);
    expect(place(320)).toBe(0);
  });

  it('are shortened to a third of the chart, and whole on hover', () => {
    const name = 'The service that nobody dares to restart on a Friday';
    const { el } = draw([lane(name, { start: 0, end: 1 })], { width: 500 });
    const label = el.querySelector('.cyber-chart__lane-label');
    expect(label?.lastChild?.textContent).toMatch(/^The service.*…$/);
    expect(label?.querySelector('title')?.textContent).toBe(name);
    expect(textWidth(label?.lastChild?.textContent ?? '', 11)).toBeLessThan(500 / 3);
  });

  it('go away when `padding.left` has no room for them', () => {
    const { el } = draw(incidents, { padding: { left: 10 } });
    expect(texts(el, '.cyber-chart__lane-label')).toEqual([]);
  });

  it('leave some out when the lanes are lower than a line of text', () => {
    const { el } = draw(
      Array.from({ length: 80 }, (_, i) => lane(`lane ${i}`, { start: 0, end: i + 1 }))
    );
    const count = el.querySelectorAll('.cyber-chart__lane-label').length;
    expect(count).toBeGreaterThan(5);
    expect(count).toBeLessThan(40);
  });
});

describe('items without an end', () => {
  const running = [lane('a', { start: 0, end: 100 }), lane('b', { label: 'job', start: 60 })];

  it('are striped and run to the end of the axis', () => {
    const { el } = draw(running, { ...PLAIN, xAxis: { max: 120 } });
    const [, job] = bars(el);
    expect(boxOf(job).right).toBe(600);
    expect(paintOf(job)).toMatch(/^url\(#.*stripes/);
    expect(el.querySelectorAll('.cyber-chart__live-edge')).toHaveLength(1);
    expect(labels(el)[1]).toBe('b: job, since 60, still running');
    expect(described(el)).toContain('1 still running');
  });

  it('have some room to be seen without a range', () => {
    const { el } = draw([lane('a', { start: 0, end: 100 }, { start: 100 })]);
    const job = boxOf(bars(el)[1]);
    expect(job.right - job.left).toBeGreaterThan(20);
  });

  it('stop at `now` and say how long they have been running', () => {
    const { el } = draw(incidents, { now: at(11, 45), xAxis: { max: at(14) } });
    const [, , , loss] = bars(el);
    const line = el.querySelector('.cyber-chart__now line');
    expect(boxOf(loss).right).toBeCloseTo(Number(line?.getAttribute('x1')), 1);
    expect(labels(el)[3]).toBe(
      'Edge: Loss, since Mar 12, 2026, 11:00 AM, still running, 45m, sev1'
    );
  });

  it('that start at `now` have just begun: they end at the line, and are no milestone', () => {
    const { el } = draw([lane('a', { start: 0, end: 100 }, { start: 50 })], { ...PLAIN, now: 50 });
    const line = Number(el.querySelector('.cyber-chart__now line')?.getAttribute('x1'));
    expect(Math.abs(boxOf(bars(el)[1]).right - line)).toBeLessThanOrEqual(1);
    expect(labels(el)[1]).toBe('a: since 50, still running');
    expect(el.querySelector('.cyber-chart__milestone')).toBeNull();
    expect(el.querySelectorAll('.cyber-chart__live-edge')).toHaveLength(1);
  });
});

describe('a running item at the end of the axis', () => {
  it('has a mark when it starts there, at `now`', () => {
    for (const xAxis of [{}, { max: 10 }, { min: 10, max: 20 }]) {
      const { el } = draw([lane('a', { start: 0, end: 5 }, { label: 'b', start: 10 })], {
        ...PLAIN,
        now: 10,
        xAxis,
      });
      const started = bars(el).at(-1);
      expect(started?.getAttribute('aria-label')).toBe('a: b, since 10, still running');
      expect(started?.hasAttribute('tabindex')).toBe(true);
    }
  });

  it('goes on beyond it when `now` does, without a live end', () => {
    const { el, chart } = draw([lane('a', { start: 0 })], {
      ...PLAIN,
      now: 100,
      xAxis: { max: 50 },
    });
    expect(boxOf(bars(el)[0]).right).toBe(600);
    expect(paintOf(bars(el)[0])).toContain('stripes');
    expect(el.querySelector('.cyber-chart__live-edge, .cyber-chart__edges circle')).toBeNull();
    chart.setOptions({ xAxis: { max: 100 } });
    expect(el.querySelectorAll('.cyber-chart__live-edge')).toHaveLength(1);
  });
});

describe('items that have not started', () => {
  const planned = [lane('a', { start: 0, end: 100 }), lane('b', { label: 'job', start: 90 })];
  const outline = (el: Element) => bars(el)[1].getAttribute('stroke-dasharray');

  it('say so in the label, the tooltip, the table and the description', () => {
    const { el } = draw(planned, { now: 50 });
    expect(labels(el)[1]).toBe('b: job, from 90, not started');
    bars(el)[1].focus();
    expect(plain(document.querySelector('.cyber-chart-tooltip')?.textContent)).toContain(
      'from 90, not started'
    );
    expect(texts(el, 'tbody tr:last-child > *')).toEqual(['b', 'job', '90', 'not started', '']);
    expect(described(el)).toContain('1 not started');
    expect(document.body.textContent).not.toContain('running');
  });

  it('are an outline to the end of the axis, without the look of a running one', () => {
    const { el } = draw(planned, { ...PLAIN, now: 50 });
    const [, job] = bars(el);
    expect(boxOf(job).right).toBe(600);
    expect(paintOf(job)).not.toContain('stripes');
    expect(outline(el)).toBeTruthy();
    expect(bars(el)[0].getAttribute('stroke-dasharray')).toBeNull();
    expect(el.querySelector('.cyber-chart__live-edge')).toBeNull();
  });

  it('run once `now` has come to them, and count as running without a `now`', () => {
    const { el, chart } = draw(planned, { now: 50 });
    chart.setOptions({ now: 95 });
    expect(labels(el)[1]).toBe('b: job, since 90, still running, 5');
    expect(outline(el)).toBeNull();
    chart.setOptions({ now: undefined });
    expect(labels(el)[1]).toBe('b: job, since 90, still running');
  });
});

describe('the focus after new data', () => {
  const focused = () => plain(document.activeElement?.getAttribute('aria-label'));

  it('stays on its item when `now` moves and others are added before it', () => {
    const build = { label: 'build', start: 10 };
    const { el, chart } = draw([lane('a', { label: 'lint', start: 0, end: 8 }, build)], {
      now: 20,
    });
    bars(el)[1].focus();
    expect(focused()).toBe('a: build, since 10, still running, 10');
    chart.setOptions({
      now: 30,
      data: [
        lane('new', { label: 'plan', start: 1, end: 2 }, { label: 'build', start: 3, end: 4 }),
        lane('a', { label: 'setup', start: 0, end: 3 }, { label: 'lint', start: 4, end: 8 }, build),
      ],
    });
    expect(focused()).toBe('a: build, since 10, still running, 20');
  });
});

describe('the day under the lane names', () => {
  it.each([500, 760, 1200])('keeps clear of the first tick, %i wide', (width) => {
    const { el } = draw([lane('Not started', { start: at(9), end: at(17) })], { width });
    const spans = [...el.querySelectorAll('.cyber-chart__tick-label')].map((label) => {
      const length = (label.textContent?.length ?? 0) * 7;
      const x = Number(label.getAttribute('x'));
      const left = label.getAttribute('text-anchor') === 'start' ? x : x - length / 2;
      return { text: plain(label.textContent), left, right: left + length };
    });
    spans.sort((a, b) => a.left - b.left);
    expect(spans[0].text).toBe('Mar 12, 2026');
    expect(spans.length).toBeGreaterThan(2);
    spans.slice(1).forEach((span, i) => {
      expect(span.left, `${spans[i].text} and ${span.text}`).toBeGreaterThan(spans[i].right);
    });
  });
});

describe('now', () => {
  it('is not drawn, and not made up, without the option', () => {
    const { el } = draw(incidents);
    expect(el.querySelector('.cyber-chart__now line')).toBeNull();
    expect(described(el)).not.toContain('Now');
  });

  it('is a line with its time on the axis, which grows to show it', () => {
    const { el, chart } = draw(incidents, { now: at(13, 20) });
    expect(texts(el, '.cyber-chart__now text')).toEqual(['01:20 PM']);
    expect(described(el)).toContain('Now: Mar 12, 2026, 1:20 PM.');

    chart.setOptions({ now: at(11), xAxis: { min: at(12) } });
    expect(el.querySelector('.cyber-chart__now line')).toBeNull();
  });

  it('takes the place of the tick labels under it', () => {
    const { el } = draw(incidents, { now: at(10, 1) });
    expect(ticks(el)).not.toContain('10:00 AM');
    expect(ticks(el)).toContain('11:00 AM');
  });
});

describe('milestones', () => {
  it('are diamonds centred on their moment', () => {
    const { el } = draw([lane('a', { label: 'Go', start: 5, end: 5 }, { start: 0, end: 10 })], {
      ...PLAIN,
      xAxis: { min: 0, max: 10 },
    });
    const [, go] = bars(el);
    const { left, right } = boxOf(go);
    expect(go.classList.contains('cyber-chart__milestone')).toBe(true);
    expect((left + right) / 2).toBeCloseTo(300);
    expect(labels(el)[1]).toBe('a: Go, 5');
  });

  it('are whole at the ends of the axis', () => {
    const { el } = draw([lane('a', { start: 0, end: 0 }, { start: 9, end: 9 })], PLAIN);
    const [first, last] = bars(el).map(boxOf);
    expect(first.left).toBeGreaterThanOrEqual(0);
    expect(last.right).toBeLessThanOrEqual(600);
  });
});

describe('colours and legend', () => {
  it('names the statuses in use, in the order of `statuses`', () => {
    const { el } = draw(incidents, {
      statuses: {
        sev2: { label: 'SEV 2', color: '#ffb000' },
        unused: { label: 'Never' },
        sev1: { label: 'SEV 1', theme: 'magenta' },
      },
    });
    expect(texts(el, '.cyber-chart__legend-text')).toEqual(['SEV 2', 'SEV 1']);
    const [milestone, errors, lag] = bars(el);
    expect(paintOf(errors, 'stroke')).toContain('--cyber-magenta-500');
    expect(paintOf(lag, 'stroke')).toBe('#ffb000');
    expect(paintOf(milestone, 'stroke')).toContain('--color-accent');
    expect(labels(el)[1]).toContain('SEV 1');
    expect(described(el)).toContain('SEV 2: 1, SEV 1: 2.');
  });

  it('gives statuses without a look different colours', () => {
    const [, errors, lag] = bars(draw(incidents).el);
    expect(paintOf(errors, 'stroke')).not.toBe(paintOf(lag, 'stroke'));
  });

  it('prefers the colour of the item, then the status, then the lane', () => {
    const { el } = draw(
      [
        {
          label: 'a',
          theme: 'green',
          items: [
            { start: 0, end: 1 },
            { start: 1, end: 2, status: 's' },
            { start: 2, end: 3, status: 's', theme: 'magenta' },
            { start: 3, end: 4, status: 's', theme: 'magenta', color: '#123456' },
            { start: 4, end: 5, status: 'constructor' },
          ],
        },
      ],
      { statuses: { s: { theme: 'yellow' } } }
    );
    const strokes = bars(el).map((bar) => paintOf(bar, 'stroke'));
    ['--cyber-green-500', '--cyber-yellow-500', '--cyber-magenta-500', '#123456', 'var('].forEach(
      (color, i) => expect(strokes[i]).toContain(color)
    );
  });

  it('has no legend without statuses, or when it is off', () => {
    expect(texts(draw([lane('a', { start: 0, end: 1 })]).el, '.cyber-chart__legend-text')).toEqual(
      []
    );
    const { el } = draw(incidents, { legend: { show: false } });
    expect(texts(el, '.cyber-chart__legend-text')).toEqual([]);
  });

  it('writes hostile names as text and drops hostile colours', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const { el } = draw([
      {
        label: evil,
        color: 'red;}*{x:url(//evil)',
        items: [{ label: evil, status: evil, start: 0, end: 9 }],
      },
    ]);
    bars(el)[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(document.querySelector('img')).toBeNull();
    expect(markup(el)).not.toContain('//evil');
  });
});

describe('progress', () => {
  const plan = (progress: number) => [lane('a', { label: 'Build', start: 0, end: 10, progress })];

  it('fills the done share of the bar', () => {
    const { el } = draw(plan(0.4), PLAIN);
    const id = /#(.*)\)/.exec(paintOf(bars(el)[0]) ?? '')?.[1];
    const stops = [...el.querySelectorAll(`[id="${id}"] stop`)];
    expect(stops.map((stop) => stop.getAttribute('offset'))).toEqual(['0%', '40%', '40%']);
    expect(el.querySelector('.cyber-chart__progress-edge')?.getAttribute('x1')).toBe('240');
    expect(labels(el)).toEqual(['a: Build, 0 – 10, 10, 40% done']);
    expect(texts(el, 'tbody td').at(-1)).toBe('40%');
  });

  it.each([
    [7, '100% done'],
    [0, '0% done'],
    [-1, undefined],
    [NaN, undefined],
  ])('of %d reads %s', (progress, text) => {
    const { el } = draw(plan(progress));
    expect(labels(el)[0]?.includes('done')).toBe(Boolean(text));
    expect(labels(el)[0]).toContain(text ?? 'Build');
    expect(el.querySelector('.cyber-chart__progress-edge')).toBeNull();
  });

  it.each([
    ['only the open part is seen', 50, 100, ['0%', '0%', '0%'], undefined],
    ['only the done part is seen', 0, 40, ['0%', '100%', '100%'], undefined],
    ['both are', 25, 75, ['0%', '50%', '50%'], '300'],
    ['both are, off centre', 40, 80, ['0%', '25%', '25%'], '150'],
  ])(
    'is measured on the whole item when an end is cut off: %s',
    (_name, min, max, offsets, edge) => {
      const half = [lane('a', { start: 0, end: 100, progress: 0.5 })];
      const { el } = draw(half, { ...PLAIN, xAxis: { min, max } });
      const stops = [...el.querySelectorAll('linearGradient stop')];
      expect(stops.map((stop) => stop.getAttribute('offset'))).toEqual(offsets);
      const line = el.querySelector('.cyber-chart__progress-edge');
      expect(line?.getAttribute('x1')).toBe(edge);
      expect(labels(el)[0]).toContain('50% done');
    }
  );

  it('leaves no gradient of an earlier render behind', () => {
    const { el, chart } = draw(plan(0.4));
    chart.update(plan(0.5));
    chart.update(plan(0.6));
    expect(el.querySelectorAll('linearGradient')).toHaveLength(1);
  });
});

describe('names of items', () => {
  const names = (el: Element) =>
    [...el.querySelectorAll('.cyber-chart__bar-label')].map((label) => ({
      text: label.textContent,
      x: Number(label.getAttribute('x')),
      end: Number(label.getAttribute('x')) + textWidth(label.textContent ?? '', 11),
    }));

  it('stand in the bar, else after it, else before it', () => {
    const { el } = draw(
      [
        lane('in', { label: 'inside', start: 0, end: 50 }),
        lane('after', { label: 'behind', start: 0, end: 1 }),
        lane('before', { label: 'ahead', start: 99, end: 100 }),
      ],
      PLAIN
    );
    const [inside, after, before] = names(el);
    expect(inside.x).toBe(8);
    expect(after.x).toBeGreaterThan(boxOf(bars(el)[1]).right);
    expect(before.end).toBeLessThan(boxOf(bars(el)[2]).left);
  });

  it('never cover another item or its name', () => {
    const { el } = draw(
      [
        lane(
          'a',
          ...Array.from({ length: 40 }, (_, i) => ({
            label: `n${i}`,
            start: i * 10,
            end: i * 10 + 1 + (i % 7),
          }))
        ),
      ],
      { width: 2000 }
    );
    const written = names(el);
    expect(written.length).toBeGreaterThan(0);
    expect(written.length).toBeLessThan(40);
    const boxes = bars(el).map(boxOf);
    written.forEach(({ x, end }, i) => {
      expect(written[i + 1]?.x ?? Infinity).toBeGreaterThan(end);
      for (const { left, right } of boxes) {
        const covers = x < right && end > left;
        expect(covers && !(x >= left && end <= right)).toBe(false);
      }
    });
  });

  it('go away when the browser draws them wider than their place', () => {
    vi.spyOn(SVGTextElement.prototype, 'getComputedTextLength').mockImplementation(function (
      this: SVGTextElement
    ) {
      return this.textContent === 'Errors' ? 5000 : 1;
    });
    const { el } = draw(incidents);
    expect(names(el).map(({ text }) => text)).not.toContain('Errors');
    expect(names(el).map(({ text }) => text)).toContain('Lag');
  });

  it('can be turned off', () => {
    expect(names(draw(incidents, { showLabels: false }).el)).toEqual([]);
  });
});

describe('annotations', () => {
  it('mark moments and ranges across the lanes, and are described', () => {
    const { el, chart } = draw(incidents, {
      xAxis: { max: at(13) },
      annotations: [
        { type: 'band', x: [at(10), at(11)], label: 'Freeze', theme: 'yellow' },
        { type: 'line', x: '2026-03-12T09:30', label: 'Deploy' },
        { type: 'line', y: 5 },
        { type: 'line', x: at(20), label: 'Later' },
        { type: 'line', x: 'someday' },
      ],
    });
    expect(el.querySelectorAll('.cyber-chart__annotation--band')).toHaveLength(1);
    expect(el.querySelectorAll('.cyber-chart__annotation--line')).toHaveLength(1);
    expect(described(el)).toContain(
      'Annotations: Freeze, Mar 12, 2026, 10:00 – 11:00 AM; Deploy, Mar 12, 2026, 9:30 AM.'
    );
    chart.setOptions({ annotations: [] });
    expect(el.querySelector('[class*="annotation"]')).toBeNull();
  });

  it('are shown before the first and after the last item', () => {
    const { el } = draw([lane('a', { start: 10, end: 20 })], {
      ...PLAIN,
      annotations: [
        { type: 'line', x: 0 },
        { type: 'band', x: [30, 40] },
      ],
    });
    expect(boxOf(bars(el)[0]).left).toBe(150);
    expect(el.querySelectorAll('.cyber-chart__annotation')).toHaveLength(2);
  });
});

describe('interaction', () => {
  it('moves along a lane with left and right, and between lanes with up and down', () => {
    const { el } = draw([
      lane('a', { label: 'a1', start: 0, end: 2 }, { label: 'a2', start: 6, end: 9 }),
      lane('empty'),
      lane('b', { label: 'b1', start: 0, end: 1 }, { label: 'b2', start: 5, end: 8 }),
    ]);
    const [a1, a2, b1, b2] = bars(el);
    const go = (key: string) => {
      press(document.activeElement as Element, key);
      return document.activeElement;
    };
    a1.focus();
    expect(go('ArrowLeft')).toBe(a1);
    expect(go('ArrowRight')).toBe(a2);
    expect(go('ArrowRight')).toBe(a2);
    expect(go('ArrowDown')).toBe(b2);
    expect(go('ArrowDown')).toBe(b2);
    expect(go('ArrowLeft')).toBe(b1);
    expect(go('ArrowUp')).toBe(a1);
    expect(go('End')).toBe(b2);
    expect(go('Home')).toBe(a1);
    expect(bars(el).map((bar) => bar.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
  });

  it('emits the item and its lane', () => {
    const { el, chart } = draw(incidents);
    const heard: unknown[] = [];
    const listen = (event: ChartEvent<{ item: TimelineItem; lane: TimelineLane }>) =>
      heard.push([event.type, event.data.lane.label, event.data.item]);
    chart.on('barHover', listen);
    chart.on('barClick', listen);
    const [, errors] = bars(el);
    errors.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    errors.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    press(errors, 'Enter');
    const [item] = incidents[0].items;
    expect(heard).toEqual([
      ['barHover', 'API', item],
      ['barClick', 'API', item],
      ['barClick', 'API', item],
    ]);
  });

  it('shows what there is to know, or what `tooltip.formatter` returns', () => {
    const { el, chart } = draw(incidents);
    bars(el)[1].focus();
    expect(tooltip()).toBe(
      'API, ErrorsTime: Mar 12, 2026, 9:00 – 10:30 AMDuration: 1h 30mStatus: sev1'
    );
    const formatter = vi.fn(() => 'mine');
    chart.setOptions({ tooltip: { formatter } });
    expect(tooltip()).toBe('mine');
    expect(formatter).toHaveBeenLastCalledWith(
      expect.objectContaining({
        x: at(9),
        y: 90 * 60_000,
        label: 'Errors',
        meta: expect.objectContaining({ status: 'sev1' }) as unknown,
      }),
      expect.objectContaining({ name: 'API' })
    );
  });

  it('has more seconds where items last less than a minute', () => {
    const start = new Date(2026, 2, 12, 9, 0, 5);
    const { el } = draw([lane('a', { start, end: new Date(start.getTime() + 20_000) })]);
    expect(labels(el)).toEqual(['a: Mar 12, 2026, 9:00:05 AM – 9:00:25 AM, 20s']);
  });
});

describe('a `formatValue` that returns nothing', () => {
  it('leaves the tooltip of a bare milestone with its title', () => {
    const { el } = draw([lane('a', { label: 'Go', start: 5, end: 5 })], { formatValue: () => '' });
    expect(() => bars(el)[0].focus()).not.toThrow();
    expect(tooltip()).toContain('a, Go');
    expect(labels(el)).toEqual(['a: Go']);
  });
});

describe('accessibility', () => {
  it('counts items by the name of their status, once for each name', () => {
    const { el } = draw(
      [
        lane(
          'a',
          { start: 0, end: 5, status: 'x' },
          { start: 5, end: 9, status: 'y' },
          { start: 9, end: 10 }
        ),
      ],
      { statuses: { x: { label: 'Down' }, y: { label: 'Down' }, z: { label: 'Unused' } } }
    );
    expect(described(el)).toBe('1 lane, 3 items, 0 – 10. Down: 2.');
  });

  it('summarises the chart', () => {
    const { el } = draw(incidents);
    expect(described(el)).toBe(
      '3 lanes, 4 items, Mar 12, 2026, 8:00 AM – 12:00 PM. 1 still running. sev1: 2, sev2: 1.'
    );
    expect(el.querySelector('svg')?.getAttribute('role')).toBe('group');
    expect(described(draw([lane('a')]).el)).toBe('1 lane, 0 items.');
    const countdown = draw([lane('a', { start: -40, end: 0 })]).el;
    expect(described(countdown)).toBe('1 lane, 1 item, -40 – 0.');
  });

  it('lists the items, with the columns that they fill', () => {
    const { el } = draw(incidents);
    expect(texts(el, 'thead th')).toEqual(['Lane', 'Item', 'Start', 'End', 'Duration', 'Status']);
    expect(
      [...el.querySelectorAll('tbody tr')].map((row) =>
        [...row.children].map((cell) => plain(cell.textContent))
      )
    ).toEqual([
      ['API', 'v2', 'Mar 12, 2026, 8:00 AM', '', '', ''],
      ['API', 'Errors', 'Mar 12, 2026, 9:00 AM', 'Mar 12, 2026, 10:30 AM', '1h 30m', 'sev1'],
      ['API', 'Lag', 'Mar 12, 2026, 10:00 AM', 'Mar 12, 2026, 12:00 PM', '2h', 'sev2'],
      ['Edge', 'Loss', 'Mar 12, 2026, 11:00 AM', 'still running', '', 'sev1'],
    ]);
    const days = draw([lane('a', { start: '2026-03-02', end: '2026-03-06' })]).el;
    expect(texts(days, 'tbody tr > *')).toEqual(['a', 'Mar 2, 2026', 'Mar 6, 2026', '4d']);
  });
});

describe('motion and contrast', () => {
  it('grows the bars unless the page asks for less motion', () => {
    const moving = () =>
      draw(incidents, { animate: true }).el.querySelectorAll('svg [style*="transition"]').length;
    expect(moving()).toBeGreaterThan(4);
    document.documentElement.setAttribute('data-motion', 'reduce');
    expect(moving()).toBe(0);
  });

  it('ends every animation before an export', () => {
    const { el, chart } = draw(incidents, { animate: true });
    chart.toSVG();
    expect(bars(el).every((bar) => bar.style.opacity === '1')).toBe(true);
    expect(chart.toSVG()).not.toMatch(/scaleX\(0\)/);
  });

  it('drops the glow in high contrast', () => {
    const glowing = () => draw(incidents).el.querySelectorAll('[filter]').length;
    expect(glowing()).toBeGreaterThan(0);
    document.documentElement.setAttribute('data-contrast', 'high');
    expect(glowing()).toBe(0);
  });
});

describe('lifecycle', () => {
  it('shares no id between two charts, and every reference has its target', () => {
    const data = [...incidents, lane('p', { start: at(9), end: at(11), progress: 0.5 })];
    const ids = [1, 2].map(() => {
      const { el } = draw(data);
      const own = [...el.querySelectorAll('[id]')].map(({ id }) => id);
      for (const [, id] of markup(el).matchAll(/url\((?:&quot;|")?#([^)"&]+)/g)) {
        expect(own).toContain(id);
      }
      return own;
    });
    expect(ids[0].length).toBeGreaterThan(3);
    expect(ids[0].filter((id) => ids[1].includes(id))).toEqual([]);
  });

  it('changes data and options in place, and keeps the focus', () => {
    const { el, chart } = draw(incidents);
    const svg = el.querySelector('svg');
    bars(el)[1].focus();
    chart.update([
      lane('new', { label: 'x', start: at(1), end: at(2) }, { start: at(3), end: at(4) }),
    ]);
    expect(bars(el)).toHaveLength(2);
    expect(document.activeElement).toBe(bars(el)[1]);
    chart.setOptions({ theme: 'yellow', borderRadius: 5, height: 500 });
    expect(paintOf(bars(el)[0])).toContain('--cyber-yellow-500');
    expect(bars(el)[0].getAttribute('d')).toContain('a5 5');
    expect(el.querySelector('svg')).toBe(svg);
    expect(svg?.getAttribute('height')).toBe('500');
  });

  it('leaves nothing behind', () => {
    const { el, chart } = draw(incidents, { responsive: true, animate: true, now: at(12) });
    bars(el)[0].focus();
    chart.destroy();
    chart.destroy();
    expect(el.childNodes).toHaveLength(0);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('is reachable through createChart', () => {
    expect(createChart('timeline', mount(), { ...quiet, data: incidents })).toBeInstanceOf(
      TimelineChart
    );
  });
});

describe('edge data', () => {
  const day = new Date(2026, 0, 5);
  const cases: Array<[string, number, unknown]> = [
    ['no data', 0, undefined],
    ['no lanes', 0, []],
    ['lanes without items', 0, [{ label: 'a', items: [] }, { label: 'b' }, null, {}]],
    ['a lane without a name', 1, [{ items: [{ start: 1, end: 2 }] }]],
    ['one item', 1, [lane('a', { start: day, end: at(3) })]],
    ['one milestone', 1, [lane('a', { start: day, end: day })]],
    ['one running item', 1, [lane('a', { start: day })]],
    ['a lone zero', 1, [lane('a', { start: 0, end: 0 })]],
    [
      'items without a place in time',
      1,
      [
        {
          label: 'a',
          items: [
            null,
            {},
            { start: null, end: 5 },
            { start: NaN, end: 5 },
            { start: 'soon' },
            { start: new Date(NaN), end: day },
            { start: day, end: 'later' },
            { start: day, end: NaN },
            { start: day, end: at(4), label: 5 },
          ],
        },
      ],
    ],
    ['dates and numbers mixed', 2, [lane('a', { start: day, end: at(4) }, { start: 5, end: 9 })]],
    [
      'the first and the last date',
      2,
      [lane('a', { start: -864e13, end: 864e13 }, { start: '2026-01-01' })],
    ],
    ['numbers beyond any date', 1, [lane('a', { start: 1e18, end: 2e18 })]],
    ['the largest numbers', 0, [lane('a', { start: -Number.MAX_VALUE, end: Number.MAX_VALUE })]],
    [
      'tiny lengths',
      2,
      [lane('a', { start: 1, end: 1 + Number.EPSILON }, { start: 0, end: 1e-300 })],
    ],
  ];

  it.each(cases)('draws %s', (_name, count, data) => {
    const { el, chart } = draw(data as TimelineLane[]);
    expect(bars(el)).toHaveLength(count);
    expect(markup(el)).not.toMatch(/NaN|Infinity|undefined|null|Invalid/);
    chart.setOptions({ now: at(5), xAxis: { min: 'never', max: NaN } });
    expect(markup(el)).not.toMatch(/NaN|Infinity|undefined|null|Invalid/);
  });

  it('reads an inverted range the other way round', () => {
    const { el } = draw([lane('a', { start: at(12), end: at(9) })]);
    expect(labels(el)).toEqual(['a: Mar 12, 2026, 9:00 AM – 12:00 PM, 3h']);
  });

  it.each<[TimelineTime, TimelineTime]>([
    [50, 50],
    [80, 20],
    [500, 900],
  ])('draws a range of the axis from %s to %s', (min, max) => {
    const { el } = draw([lane('a', { start: 0, end: 100 })], { xAxis: { min, max }, now: 5 });
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
  });

  it.each([1e18, -1e18, 1e300])('draws a milestone on an axis of nothing but %d', (time) => {
    const { el } = draw([lane('a', { start: time, end: time })], {
      ...PLAIN,
      xAxis: { min: time, max: time },
    });
    expect(markup(el)).not.toMatch(/NaN|Infinity/);
    const { left, right } = boxOf(bars(el)[0]);
    expect((left + right) / 2).toBeCloseTo(0);
  });

  it.each([Infinity, NaN, 0, -4, 1e9])('ends with %d ticks', (count) => {
    const { el } = draw(incidents, { xAxis: { ticks: count } });
    expect(markup(el)).not.toMatch(/NaN/);
    expect(ticks(el).length).toBeLessThan(30);
  });

  it('draws in a chart without room', () => {
    const { el } = draw(incidents, { width: 10, height: 10, now: at(9) });
    expect(markup(el)).not.toMatch(/NaN|Infinity|(width|height)="-/);
  });

  // The simulated DOM is slow on a busy machine
  it('draws 5,000 items, crowded or in one pile', { timeout: 30_000 }, () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ start: i, end: i + 1 + (i % 50) }));
    const pile = Array.from({ length: 5000 }, (_, i) => ({ start: i, end: 5000 }));
    for (const items of [many, pile]) {
      const { el } = draw([lane('a', ...items)]);
      expect(bars(el)).toHaveLength(5000);
      expect(markup(el)).not.toMatch(/NaN|Infinity/);
    }
  });
});
