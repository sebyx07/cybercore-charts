// @vitest-environment happy-dom
/**
 * React wrapper of the timeline chart.
 */

import { cleanup, render } from '@testing-library/react';
import { createElement, createRef, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TimelineChart } from '../../src/charts/TimelineChart';
import { CyberTimelineChart } from '../../src/react';
import { press, resetDocument } from '../helpers/dom';

import type { CyberTimelineChartRef } from '../../src/react';
import type { ChartEvent, TimelineEventData, TimelineLane } from '../../src/types';

const LANES: TimelineLane[] = [
  { label: 'api', items: [{ label: 'build', start: 0, end: 5 }, { start: 6 }] },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetDocument();
});

describe('CyberTimelineChart', () => {
  it('passes options to the chart, events to their props and the rest to the container', () => {
    const onBarHover = vi.fn();
    const onBarClick = vi.fn<(event: ChartEvent<TimelineEventData>) => void>();
    const { container } = render(
      createElement(CyberTimelineChart, {
        data: LANES,
        now: 9,
        animate: false,
        id: 'plan',
        onBarHover,
        onBarClick,
      })
    );
    const host = container.firstElementChild;
    expect(host?.id).toBe('plan');
    expect(host?.hasAttribute('now')).toBe(false);
    expect(host?.querySelector('.cyber-chart__now line')).not.toBeNull();

    const bar = container.querySelector<SVGElement>('[data-item="0"]') as SVGElement;
    bar.focus();
    press(bar, 'Enter');
    const event = { data: { item: LANES[0].items[0], lane: LANES[0] } };
    expect(onBarHover).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(event));
    expect(onBarClick).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(event));
    expect(onBarClick.mock.calls[0][0].data.item.label).toBe('build');
  });

  it('updates in place and exposes the chart', () => {
    const ref = createRef<CyberTimelineChartRef>();
    const view = (data: TimelineLane[]) =>
      createElement(CyberTimelineChart, { ref, data, animate: false });
    const { container, rerender } = render(view(LANES));
    const svg = container.querySelector('svg');
    rerender(view([...LANES, ...LANES]));
    expect(container.querySelector('svg')).toBe(svg);
    expect(container.querySelectorAll('.cyber-chart__bar')).toHaveLength(4);
    expect(ref.current?.getChart()).toBeInstanceOf(TimelineChart);
  });

  it('leaves one chart after a StrictMode double mount and none after unmount', () => {
    const { container, unmount } = render(
      createElement(StrictMode, null, createElement(CyberTimelineChart, { data: LANES }))
    );
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    unmount();
    expect(document.querySelector('svg, table')).toBeNull();
  });

  it('renders an empty container on the server', () => {
    expect(renderToString(createElement(CyberTimelineChart, { data: LANES }))).toBe(
      '<div class="cyber-chart-container"></div>'
    );
  });
});
