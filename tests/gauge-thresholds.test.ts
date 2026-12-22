// @vitest-environment happy-dom
/**
 * Gauge thresholds: the value arc has the colour of the zone it ends in.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { GaugeChart } from '../src/charts/GaugeChart';

import { mount, resetDocument } from './helpers/dom';

import type { GaugeThreshold } from '../src/types';

const ZONES: GaugeThreshold[] = [
  { value: 100, color: '#c00000' },
  { value: 60, color: '#00c000' },
  { value: 85, color: '#c0c000' },
];

function arcColor(value: number, thresholds: GaugeThreshold[] = ZONES): string {
  const el = mount();
  new GaugeChart(el, { value, thresholds, animate: false });
  return el.querySelector<SVGElement>('.cyber-chart__value-arc')!.style.getPropertyValue('stroke');
}

/** Colour of the painted zone that contains a value: zones run from the previous threshold */
function zoneColor(value: number): string {
  const el = mount();
  new GaugeChart(el, { value: 0, thresholds: ZONES, animate: false });
  const zones = [...el.querySelectorAll('.cyber-chart__threshold')];
  const sorted = [...ZONES].sort((a, b) => a.value - b.value);
  return zones[sorted.findIndex((zone) => value <= zone.value)].getAttribute('stroke')!;
}

afterEach(resetDocument);

describe('gauge thresholds', () => {
  it.each([0, 30, 60, 60.1, 85, 87, 100])('colour %d like the zone painted under it', (value) => {
    expect(arcColor(value)).toBe(zoneColor(value));
  });

  it('give a boundary value to the zone that ends there', () => {
    expect(arcColor(60)).toBe('#00c000');
    expect(arcColor(85)).toBe('#c0c000');
  });

  it('keep the last colour above the last threshold', () => {
    expect(arcColor(95, ZONES.slice(1))).toBe('#c0c000');
  });

  it('fall back to the theme of the threshold, then of the chart', () => {
    expect(arcColor(10, [{ value: 50, theme: 'magenta' }])).toContain('--cyber-magenta-500');
    expect(arcColor(10, [{ value: 50 }])).toContain('--color-accent');
    expect(arcColor(10, [])).toContain('--color-accent');
  });
});
