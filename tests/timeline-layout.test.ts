/**
 * What a timeline computes before it draws: moments, durations across clock changes, rows, shapes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { assignRows, barPath, durationText, toTime } from '../src/charts/timeline-layout';

beforeEach(() => {
  // Clocks go forward on 8 March 2026 and back on 1 November
  vi.stubEnv('TZ', 'America/New_York');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('toTime', () => {
  it('reads text without a time zone as local time, also a day or a month alone', () => {
    expect(toTime('2026-03-02')).toBe(new Date(2026, 2, 2).getTime());
    expect(toTime('2026-03')).toBe(new Date(2026, 2, 1).getTime());
    expect(toTime('2026-03-02T09:30')).toBe(new Date(2026, 2, 2, 9, 30).getTime());
    expect(toTime('2026-03-02T09:30:00Z')).toBe(Date.UTC(2026, 2, 2, 9, 30));
    expect(toTime('2026-03-02T09:30:00+02:00')).toBe(Date.UTC(2026, 2, 2, 7, 30));
  });

  it('takes dates and numbers as they are', () => {
    expect(toTime(new Date(5))).toBe(5);
    expect(toTime(-1.5)).toBe(-1.5);
  });

  it.each([null, undefined, '', 'soon', NaN, Infinity, new Date(NaN), {}, true])(
    'finds no moment in %s',
    (value) => {
      expect(toTime(value)).toBeNaN();
    }
  );
});

describe('durationText', () => {
  const text = (length: number, locale = 'en-US') => durationText(0, length, locale);

  it.each([
    [250, '250ms'],
    [1500, '1s 500ms'],
    [60_000, '1m'],
    [88 * 60_000, '1h 28m'],
    [25 * 36e5, '1d 1h'],
    [400 * 864e5, '400d'],
  ])('writes %d ms in its two largest units', (length, expected) => {
    expect(text(length)).toBe(expected);
  });

  it('carries over what rounds up to the next unit', () => {
    expect(text(59 * 60_000 + 59_900)).toBe('1h');
    expect(text(23 * 36e5 + 40 * 60_000)).toBe('23h 40m');
  });

  it('follows the locale', () => {
    expect(text(2 * 36e5, 'de-DE')).toMatch(/^2\s?(Std|h)/);
  });

  it('counts days by the calendar when the clocks change', () => {
    const day = (month: number, date: number, hour = 0) =>
      new Date(2026, month, date, hour).getTime();
    expect(durationText(day(2, 8), day(2, 9), 'en-US')).toBe('1d');
    expect(durationText(day(2, 7), day(2, 10), 'en-US')).toBe('3d');
    expect(durationText(day(10, 1), day(10, 2), 'en-US')).toBe('1d');
    // Three o'clock comes one hour after one o'clock that night
    expect(durationText(day(2, 8, 1), day(2, 8, 3), 'en-US')).toBe('1h');
  });
});

describe('assignRows', () => {
  type Span = [number, number];

  /** The most spans that any moment is inside of */
  function depth(spans: Span[]): number {
    return Math.max(...spans.map(([at]) => spans.filter(([a, b]) => a <= at && b > at).length));
  }

  it('puts overlapping spans in rows of their own, the first row first', () => {
    expect(
      assignRows([
        [0, 10],
        [2, 4],
        [3, 8],
        [5, 6],
        [10, 12],
        [11, 13],
      ])
    ).toEqual([0, 1, 2, 1, 0, 1]);
  });

  it('answers in the order it was asked', () => {
    expect(
      assignRows([
        [5, 9],
        [0, 6],
      ])
    ).toEqual([1, 0]);
    expect(assignRows([])).toEqual([]);
  });

  it('keeps the shortest spans apart too', () => {
    expect(
      assignRows([
        [0, 5e-7],
        [0, 1e-6],
        [1e-6, 2e-6],
      ])
    ).toEqual([0, 1, 0]);
  });

  it('never overlaps, with as few rows as possible', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 40; round++) {
      const spans = Array.from({ length: 60 }, (): Span => {
        const start = Math.round(random() * 100);
        return [start, start + 1 + Math.round(random() * 20)];
      });
      const rows = assignRows(spans);
      expect(Math.max(...rows) + 1).toBe(depth(spans));
      spans.forEach(([a, b], i) =>
        spans.slice(i + 1).forEach(([c, d], j) => {
          expect(rows[i] === rows[i + 1 + j] && a < d && c < b).toBe(false);
        })
      );
    }
  });

  it('is quick with 100,000 spans that all overlap', () => {
    const rows = assignRows(Array.from({ length: 100_000 }, (_, i): Span => [i, 1e6]));
    expect(rows.at(-1)).toBe(99_999);
  }, 5000);
});

describe('barPath', () => {
  const bar = { x: 10, y: 20, width: 60, height: 24, cutStart: false, cutEnd: false, open: false };

  it('cuts one corner off', () => {
    expect(barPath(bar, 0)).toBe('M10 20H63L70 27V44H10Z');
  });

  it('rounds all corners instead', () => {
    expect(barPath(bar, 4).match(/a4 4/g)).toHaveLength(4);
    // Never more than half the bar
    expect(barPath({ ...bar, width: 4 }, 50)).toContain('a2 2');
  });

  it('points to where an item goes on, and ends straight while it is running', () => {
    expect(barPath({ ...bar, cutStart: true, cutEnd: true }, 0)).toBe(
      'M16 20H64L70 32L64 44H16L10 32Z'
    );
    expect(barPath({ ...bar, open: true }, 0)).toBe('M10 20H70V44H10Z');
  });
});
