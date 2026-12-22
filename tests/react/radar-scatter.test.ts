// @vitest-environment happy-dom
/**
 * React wrappers of the radar and scatter charts.
 */

import { cleanup, render } from '@testing-library/react';
import { createElement, createRef, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RadarChart } from '../../src/charts/RadarChart';
import { ScatterChart } from '../../src/charts/ScatterChart';
import { CyberRadarChart, CyberScatterChart } from '../../src/react';
import { resetDocument } from '../helpers/dom';

import type { CyberRadarChartRef, CyberScatterChartRef } from '../../src/react';

const AXES = [
  { x: 'Speed', y: 3 },
  { x: 'Armor', y: 5 },
  { x: 'Range', y: 4 },
];
const POINTS = [
  { x: 1, y: 3 },
  { x: 2, y: 5 },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetDocument();
});

describe('CyberRadarChart', () => {
  it('passes chart options to the chart and the rest to the container', () => {
    const { container } = render(
      createElement(CyberRadarChart, {
        data: AXES,
        axes: ['Speed', 'Armor'],
        max: 10,
        animate: false,
        id: 'build',
        className: 'panel',
      })
    );
    const host = container.firstElementChild!;
    expect(host.id).toBe('build');
    expect(host.className).toBe('cyber-chart-container panel');
    // `max` is also an HTML attribute: it must reach the chart only
    expect(host.hasAttribute('max')).toBe(false);
    expect(host.querySelectorAll('.cyber-chart__marker')).toHaveLength(2);
  });

  it('updates in place, exposes the chart and fires pointClick', () => {
    const ref = createRef<CyberRadarChartRef>();
    const onPointClick = vi.fn();
    const view = (max: number) =>
      createElement(CyberRadarChart, { ref, data: AXES, max, animate: false, onPointClick });
    const { container, rerender } = render(view(10));
    const svg = container.querySelector('svg');
    rerender(view(20));
    expect(container.querySelector('svg')).toBe(svg);
    expect(ref.current?.getChart()).toBeInstanceOf(RadarChart);
    container
      .querySelector('.cyber-chart__marker')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onPointClick).toHaveBeenCalledOnce();
  });
});

describe('CyberScatterChart', () => {
  it('survives StrictMode with one chart and removes it on unmount', () => {
    const ref = createRef<CyberScatterChartRef>();
    const { container, unmount } = render(
      createElement(
        StrictMode,
        null,
        createElement(CyberScatterChart, { ref, data: POINTS, showTrendLine: true, animate: false })
      )
    );
    expect(ref.current?.getChart()).toBeInstanceOf(ScatterChart);
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    expect(container.querySelectorAll('.cyber-chart__trend-line')).toHaveLength(1);
    unmount();
    expect(document.querySelectorAll('svg')).toHaveLength(0);
  });

  it('renders an empty container on the server', () => {
    expect(renderToString(createElement(CyberScatterChart, { data: POINTS }))).toBe(
      '<div class="cyber-chart-container"></div>'
    );
  });
});
