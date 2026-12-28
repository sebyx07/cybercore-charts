// @vitest-environment happy-dom
/**
 * Zoom of the line chart through the React wrapper.
 */

import { cleanup, render } from '@testing-library/react';
import { createElement, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CyberLineChart } from '../../src/react';
import { numbers, resetDocument } from '../helpers/dom';

import type { CyberLineChartRef } from '../../src/react';

const data = Array.from({ length: 21 }, (_, x) => ({ x, y: x % 5 }));

afterEach(() => {
  cleanup();
  resetDocument();
});

describe('CyberLineChart with zoom', () => {
  it('tells onZoom, and keeps the range when the parent renders again', () => {
    const ref = createRef<CyberLineChartRef>();
    const onZoom = vi.fn();
    const view = (lineWidth: number) =>
      createElement(CyberLineChart, { ref, data, lineWidth, onZoom, zoom: {}, animate: false });
    const { container, rerender } = render(view(2));
    expect(container.querySelector('[zoom]')).toBeNull();

    ref.current!.getChart()!.zoomTo(5, 10);
    expect(onZoom).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { from: 5, to: 10, zoomed: true, active: false } })
    );
    rerender(view(4));
    expect(numbers(container, '.cyber-chart__point', 'cx')).toHaveLength(6);
    expect(container.querySelector('[role="button"]')).not.toBeNull();
    expect(onZoom).toHaveBeenCalledTimes(1);
  });
});
