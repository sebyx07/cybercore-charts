// @vitest-environment happy-dom
/**
 * React wrapper of the sankey chart.
 */

import { cleanup, render } from '@testing-library/react';
import { createElement, createRef, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SankeyChart } from '../../src/charts/SankeyChart';
import { CyberSankeyChart } from '../../src/react';
import { press, resetDocument } from '../helpers/dom';

import type { CyberSankeyChartRef } from '../../src/react';
import type { SankeyLink } from '../../src/types';

const links: SankeyLink[] = [
  { source: 'a', target: 'b', value: 3 },
  { source: 'b', target: 'c', value: 2 },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetDocument();
});

describe('CyberSankeyChart', () => {
  it('passes options to the chart, other props to the container, and updates in place', () => {
    const ref = createRef<CyberSankeyChartRef>();
    const view = (data: SankeyLink[]) =>
      createElement(CyberSankeyChart, {
        ref,
        data,
        animate: false,
        orientation: 'vertical',
        id: 'flow',
      });
    const { container, rerender } = render(view(links));
    const host = container.firstElementChild;
    const svg = container.querySelector('svg');
    expect(host?.id).toBe('flow');
    expect(host?.hasAttribute('orientation')).toBe(false);

    rerender(view([...links, { source: 'a', target: 'c', value: 1 }]));
    expect(container.querySelector('svg')).toBe(svg);
    expect(container.querySelectorAll('.cyber-chart__link')).toHaveLength(3);
    expect(ref.current?.getChart()).toBeInstanceOf(SankeyChart);
  });

  it('fires onPointClick for a node and onSegmentClick for a link', () => {
    const onPointClick = vi.fn();
    const onSegmentClick = vi.fn();
    const { container } = render(
      createElement(CyberSankeyChart, { data: links, animate: false, onPointClick, onSegmentClick })
    );
    press(container.querySelector('.cyber-chart__node')!, 'Enter');
    press(container.querySelector('.cyber-chart__link')!, 'Enter');
    expect(onPointClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { node: { id: 'a' }, incoming: 0, outgoing: 3 } })
    );
    expect(onSegmentClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        data: { link: links[0], source: { id: 'a' }, target: { id: 'b' } },
      })
    );
  });

  it('leaves one chart after a StrictMode double mount, and an empty container on a server', () => {
    const chart = createElement(CyberSankeyChart, { data: links, animateFlow: true });
    const { container, unmount } = render(createElement(StrictMode, null, chart));
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    unmount();
    expect(document.querySelector('svg, table')).toBeNull();
    expect(renderToString(chart)).toBe('<div class="cyber-chart-container"></div>');
  });
});
