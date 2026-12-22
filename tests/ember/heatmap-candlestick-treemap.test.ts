// @vitest-environment happy-dom
/**
 * The cyberChart modifier with the heatmap, candlestick and treemap charts.
 */

import { destroy as destroyDestroyable } from '@ember/destroyable';
import { run } from '@ember/runloop';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CandlestickChart } from '../../src/charts/CandlestickChart';
import { HeatmapChart } from '../../src/charts/HeatmapChart';
import { TreemapChart } from '../../src/charts/TreemapChart';
import CyberChartModifier from '../../src/ember';
import { mount, press, resetDocument } from '../helpers/dom';

afterEach(resetDocument);

describe('cyberChart modifier', () => {
  it.each([
    ['heatmap', HeatmapChart, { data: [{ x: 'a', y: 'r', value: 1 }] }, 'onPointClick'],
    [
      'candlestick',
      CandlestickChart,
      { data: [{ x: 'a', open: 1, high: 3, low: 0, close: 2 }] },
      'onBarClick',
    ],
    ['treemap', TreemapChart, { data: [{ label: 'a', value: 1 }] }, 'onSegmentClick'],
  ])('renders a %s, forwards its events and destroys it', (type, Chart, options, event) => {
    const element = mount();
    const onCreated = vi.fn();
    const onClick = vi.fn();
    const named = { ...options, animate: false, onCreated, [event]: onClick };
    const modifier = new CyberChartModifier({} as never, { positional: [type], named } as never);

    modifier.modify(element, [type] as never, named);
    expect(onCreated.mock.calls[0]?.[0]).toBeInstanceOf(Chart);
    element.querySelectorAll('[data-item="0"]').forEach((mark) => press(mark, 'Enter'));
    expect(onClick).toHaveBeenCalledOnce();

    run(() => destroyDestroyable(modifier));
    expect(element.childNodes).toHaveLength(0);
  });
});
