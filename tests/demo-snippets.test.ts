/**
 * The code the demo site prints for a chart: run as it is, it gives the data the page draws.
 */

import { runInThisContext } from 'node:vm';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { toJs } from '../demo/src/lib/snippets';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** What the printed literal evaluates to on a reader's page */
const run = (value: unknown) => runInThisContext(`(${toJs(value)})`) as unknown;

/** 30 records, one every `hours` hours from a local midnight */
const every = (hours: number, more: object = {}) =>
  Array.from({ length: 30 }, (_, i) => ({ x: new Date(2026, 5, 1, i * hours), y: i, ...more }));

describe('a long list of records with dates', () => {
  it.each([
    ['days', () => every(24)],
    ['hours, midnight among them', () => every(3)],
    ['days beside a text with a capital T', () => every(24, { label: 'Total' })],
  ])('keeps local time: %s', (_name, records) => {
    for (const zone of ['America/New_York', 'UTC', 'Asia/Tokyo']) {
      vi.stubEnv('TZ', zone);
      const data = records();
      expect(run(data), zone).toEqual(data);
    }
  });
});
