// @vitest-environment happy-dom
/**
 * React wrappers of the heatmap, candlestick and treemap charts.
 */

import { cleanup, render } from '@testing-library/react';
import { createElement, createRef, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CandlestickChart } from '../../src/charts/CandlestickChart';
import { TreemapChart } from '../../src/charts/TreemapChart';
import { CyberCandlestickChart, CyberHeatmapChart, CyberTreemapChart } from '../../src/react';
import { press, resetDocument } from '../helpers/dom';

import type {
  CandlestickPoint,
  CyberTreemapChartRef,
  HeatmapCell,
  TreemapItem,
} from '../../src/react';

const CELLS: HeatmapCell[] = [
  { x: 'Mon', y: 'api', value: 3 },
  { x: 'Tue', y: 'api', value: 5 },
];
const SESSIONS: CandlestickPoint[] = [{ x: 'Mon', open: 1, high: 4, low: 0, close: 3 }];
const TILES: TreemapItem[] = [
  { label: 'api', value: 3 },
  { label: 'db', value: 1 },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetDocument();
});

describe('heatmap, candlestick and treemap components', () => {
  it('pass options to the chart and other props to the container', () => {
    const { container } = render(
      createElement(CyberHeatmapChart, {
        data: CELLS,
        min: 0,
        max: 5,
        scale: 'diverging',
        animate: false,
        id: 'load',
        className: 'panel',
      })
    );

    const host = container.firstElementChild;
    expect(host?.id).toBe('load');
    expect(host?.className).toBe('cyber-chart-container panel');
    // `min`, `max` and `scale` are HTML or SVG attributes too
    expect(['min', 'max', 'scale'].some((name) => host?.hasAttribute(name))).toBe(false);
    expect(host?.querySelectorAll('.cyber-chart__cell')).toHaveLength(2);
  });

  it('update in place and expose the chart', () => {
    const ref = createRef<CyberTreemapChartRef>();
    const view = (data: TreemapItem[]) =>
      createElement(CyberTreemapChart, { ref, data, animate: false });
    const { container, rerender } = render(view(TILES));
    const svg = container.querySelector('svg');

    rerender(view([...TILES, { label: 'cache', value: 4 }]));

    expect(container.querySelector('svg')).toBe(svg);
    expect(ref.current?.getChart()).toBeInstanceOf(TreemapChart);
    expect(ref.current?.getChart()?.getTotal()).toBe(8);
  });

  it('fire their event props', () => {
    const onPointClick = vi.fn();
    const onBarClick = vi.fn();
    const onSegmentClick = vi.fn();
    const quiet = { animate: false } as const;
    const { container } = render(
      createElement(
        'div',
        null,
        createElement(CyberHeatmapChart, { ...quiet, data: CELLS, onPointClick }),
        createElement(CyberCandlestickChart, { ...quiet, data: SESSIONS, onBarClick }),
        createElement(CyberTreemapChart, { ...quiet, data: TILES, onSegmentClick })
      )
    );
    container.querySelectorAll('[data-item="0"]').forEach((mark) => press(mark, 'Enter'));

    expect(onPointClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { point: CELLS[0] } })
    );
    expect(onBarClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { point: SESSIONS[0], sessions: SESSIONS } })
    );
    expect(onSegmentClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: TILES[0] })
    );
  });

  it('leave one chart after a StrictMode double mount and none after unmount', () => {
    const destroy = vi.spyOn(CandlestickChart.prototype, 'destroy');
    const { container, unmount } = render(
      createElement(
        StrictMode,
        null,
        createElement(CyberCandlestickChart, { data: SESSIONS, animate: false })
      )
    );

    expect(destroy).toHaveBeenCalledOnce();
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    unmount();
    expect(destroy).toHaveBeenCalledTimes(2);
    expect(document.querySelector('svg, table')).toBeNull();
  });

  it('render an empty container on the server', () => {
    const html = [
      createElement(CyberHeatmapChart, { data: CELLS }),
      createElement(CyberCandlestickChart, { data: SESSIONS }),
      createElement(CyberTreemapChart, { data: TILES }),
    ].map((element) => renderToString(element));

    expect(new Set(html)).toEqual(new Set(['<div class="cyber-chart-container"></div>']));
  });
});
