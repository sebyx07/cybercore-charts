// @vitest-environment happy-dom
/**
 * Ember adapter: the radar and scatter charts through the cyberChart modifier.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { RadarChart } from '../../src/charts/RadarChart';
import { ScatterChart } from '../../src/charts/ScatterChart';
import CyberChartModifier from '../../src/ember';
import { mount, resetDocument } from '../helpers/dom';

afterEach(resetDocument);

describe('cyberChart modifier', () => {
  it.each([
    ['radar', RadarChart, { data: [{ x: 'Speed', y: 3 }], axes: ['Speed'], max: 10 }],
    ['scatter', ScatterChart, { data: [{ x: 1, y: 3, size: 4 }], showTrendLine: true }],
  ])('draws a %s chart and routes its events', (type, ChartClass, options) => {
    const element = mount();
    const onCreated = vi.fn();
    const onPointClick = vi.fn();
    const named = { ...options, animate: false, onCreated, onPointClick };
    const modifier = new CyberChartModifier({} as never, { positional: [type], named } as never);
    modifier.modify(element, [type as 'radar'], named);

    expect(onCreated.mock.calls[0]?.[0]).toBeInstanceOf(ChartClass);
    const marker = element.querySelector('.cyber-chart__marker')!;
    marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onPointClick).toHaveBeenCalledOnce();
  });
});
