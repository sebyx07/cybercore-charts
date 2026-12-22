/**
 * Nice ranges and ticks at the edges of what a number can hold.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { generateTicks, niceExtent } from '../src/utils/math';

afterEach(() => vi.restoreAllMocks());

describe('generateTicks', () => {
  it.each<[number, number, number, number[]]>([
    [0, 100, 5, [0, 20, 40, 60, 80, 100]],
    [-40, 90, 5, [-50, 0, 50, 100]],
    [0, 1, 5, [0, 0.2, 0.4, 0.6, 0.8, 1]],
    [-0.4, 0.4, 4, [-0.4, -0.2, 0, 0.2, 0.4]],
    [7, 7, 5, [6.3, 6.8, 7.3, 7.8]],
    [0, 0, 5, [0, 0.2, 0.4, 0.6, 0.8, 1]],
  ])('keeps the ticks of an ordinary range: %d to %d', (min, max, count, ticks) => {
    expect(generateTicks(min, max, count)).toEqual(ticks);
  });

  it('ends where adding a step no longer changes the number', () => {
    const ticks = generateTicks(1e16, 1e16 + 4, 5);
    expect(ticks[0]).toBe(1e16);
    expect(ticks.at(-1)).toBe(1e16 + 4);
    expect(new Set(ticks).size).toBe(ticks.length);
  });

  it('keeps tiny ranges apart instead of rounding them to zero', () => {
    expect(generateTicks(0, 1e-12, 5)).toEqual([0, 2e-13, 4e-13, 6e-13, 8e-13, 1e-12]);
    expect(generateTicks(-3e-15, 3e-15, 6)).toContain(1e-15);
  });

  it.each<[number, number, number]>([
    [0, Number.MAX_VALUE, 5],
    [-Number.MAX_VALUE, Number.MAX_VALUE, 5],
    [Number.MAX_VALUE, Number.MAX_VALUE, 5],
    [0, Number.MIN_VALUE, 5],
    [Number.MIN_VALUE, Number.MIN_VALUE, 5],
    [1, 1 + Number.EPSILON, 5],
    [-1e300, 1e-300, 5],
    [0, 1, 1e12],
    [0, 1, Infinity],
    [0, 1, NaN],
    [0, 1, 0],
    [0, 1, -3],
    [NaN, Infinity, 5],
  ])('returns finite, ascending, bounded ticks for %d to %d in %d steps', (min, max, count) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ticks = generateTicks(min, max, count);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.length).toBeLessThanOrEqual(1100);
    ticks.forEach((tick, i) => {
      expect(Number.isFinite(tick)).toBe(true);
      expect(i === 0 || tick > ticks[i - 1]).toBe(true);
    });
    for (const edge of niceExtent(min, max, count)) {
      expect(Number.isFinite(edge)).toBe(true);
    }
  });
});
