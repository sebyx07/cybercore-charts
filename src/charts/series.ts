/**
 * CyberCore Charts - Series Helpers
 * Data normalisation, colours, table and summary shared by the
 * cartesian (line and bar) charts.
 */

import { counted, MAX_TABLE_ROWS } from '../utils/a11y';
import { dateText, formatNumber } from '../utils/format';
import { safeColor, seriesColor, themeColor } from '../utils/theme';

import type { Totals } from '../features/stack';
import type { ChartTheme, DataPoint, DataSeries } from '../types';
import type { ChartDataTable } from '../utils/a11y';
import type { Clock } from '../utils/format';

/** Options keys that have no default value */
export type UndefaultedOptionKeys = 'ariaLabel' | 'description' | 'locale';

/**
 * Accepts a flat point array or a series array and returns series.
 */
export function normalizeSeries(data: DataPoint[] | DataSeries[] | undefined): DataSeries[] {
  if (!data || data.length === 0) {
    return [];
  }
  const first = (data as Array<DataPoint | DataSeries | null>).find(isPresent);
  if (typeof first === 'object' && 'data' in first) {
    // A series still waiting for its data is an empty one
    return (data as DataSeries[])
      .filter(isPresent)
      .map((series) => (isPresent(series.data) ? series : { ...series, data: [] }));
  }
  return [{ id: 'series-0', name: 'Series 1', data: data as DataPoint[] }];
}

/**
 * Colour of a series: its own colour or theme first; otherwise the chart
 * theme for a lone series, or the categorical palette by position.
 */
export function seriesPaint(
  series: DataSeries,
  index: number,
  count: number,
  chartTheme: ChartTheme
): string {
  const paint = series.theme
    ? themeColor(series.theme)
    : count === 1
      ? themeColor(chartTheme)
      : seriesColor(index, chartTheme);
  return series.color ? safeColor(series.color, paint) : paint;
}

/** Whether a value is neither null nor undefined */
export function isPresent<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/** Whether an x value has a place on an axis: not missing, `NaN` or an invalid date */
export function hasPlace(x: DataPoint['x'] | null | undefined): x is DataPoint['x'] {
  return isPresent(x) && !Number.isNaN(x instanceof Date ? x.getTime() : x);
}

/** Whether a point can be plotted: an x value with a place, and a finite y value */
export function hasValue(point: DataPoint | null | undefined): point is DataPoint {
  return isPresent(point) && hasPlace(point.x) && Number.isFinite(point.y);
}

/** Stable key of an x value: dates by time, everything else as it is */
export function xKey(x: DataPoint['x']): string | number {
  return x instanceof Date ? `date:${x.getTime()}` : x;
}

/** Display text of an x value; empty for one without a place */
export function formatX(x: DataPoint['x'], locale?: string, clock?: Clock): string {
  if (!hasPlace(x)) {
    return '';
  }
  if (x instanceof Date) {
    return dateText(x, locale, clock);
  }
  // 0.1 + 0.2 reads 0.3
  return String(typeof x === 'number' ? Number(x.toPrecision(15)) : x);
}

/** The time that tells distinct dates apart, and whether they all fall on one day */
export function clockOf(xs: Array<DataPoint['x']>): { clock: Clock; oneDay: boolean } {
  const days = new Set<number>();
  const minutes = new Set<number>();
  let dates = 0;
  for (const x of xs) {
    if (x instanceof Date) {
      dates++;
      const minute = Math.floor(x.getTime() / 6e4);
      minutes.add(minute);
      days.add(Math.floor((minute - x.getTimezoneOffset()) / 1440));
    }
  }
  return {
    clock: days.size === dates ? 0 : minutes.size === dates ? 1 : 2,
    oneDay: days.size === 1,
  };
}

/** A row past the limit of the table */
const UNSHOWN: string[] = [];

/**
 * One row per distinct x value, one column per series. The row-header column is
 * named after the x axis, or "Label": an empty header cell is unnamed for screen readers.
 * @param totals - Of a stack, by the key of the x value: adds a last column. A series that counts
 * between two of its points is written with "≈", so the row adds up
 */
export function seriesTable(
  series: DataSeries[],
  caption: string,
  nameOf: (point: DataPoint) => string,
  locale?: string,
  xLabel?: string,
  totals?: Totals
): ChartDataTable {
  /** What a series counts with where it has no value */
  const partOf = (part?: number) => (part === undefined ? '' : `≈ ${formatNumber(part, locale)}`);
  const rows = new Map<string | number, string[]>();
  series.forEach((s, column) => {
    for (const point of s.data) {
      if (!isPresent(point)) {
        continue;
      }
      const key = xKey(point.x);
      let row = rows.get(key);
      // Without a place on the axis a point is in no stack
      const sums = totals?.get(key);
      if (!row) {
        // Rows past the limit are only counted
        row =
          rows.size < MAX_TABLE_ROWS
            ? [nameOf(point), ...series.map((_, i) => partOf(sums?.parts[i]))]
            : UNSHOWN;
        if (totals && row.length > 0) {
          row.push(sums ? formatNumber(sums.total, locale) : '');
        }
        rows.set(key, row);
      }
      if (row.length > 0) {
        const counts = !totals || s.visible !== false;
        row[column + 1] =
          counts && hasValue(point) ? formatNumber(point.y, locale) : partOf(sums?.parts[column]);
      }
    }
  });
  return {
    caption,
    headers: [xLabel || 'Label', ...series.map((s) => s.name), ...(totals ? ['Total'] : [])],
    rows: [...rows.values()],
  };
}

/** Whether two lists of series have the same points; their looks may differ */
export function samePoints(a: DataSeries[], b: DataSeries[]): boolean {
  const same = (p?: DataPoint, q?: DataPoint) =>
    Object.is(p?.y, q?.y) && xKey(p?.x ?? '') === xKey(q?.x ?? '');
  return (
    a.length === b.length &&
    a.every(
      ({ data }, i) =>
        data.length === b[i].data.length && data.every((point, k) => same(point, b[i].data[k]))
    )
  );
}

/**
 * Plain-language summary: point count and each series' range.
 */
export function seriesSummary(series: DataSeries[], locale?: string): string {
  const parts: string[] = [];
  let total = 0;
  for (const s of series) {
    let min = Infinity;
    let max = -Infinity;
    for (const point of s.data) {
      if (hasValue(point)) {
        total++;
        min = Math.min(min, point.y);
        max = Math.max(max, point.y);
      }
    }
    if (min <= max && parts.length < 5) {
      parts.push(`${s.name}: min ${formatNumber(min, locale)}, max ${formatNumber(max, locale)}.`);
    }
  }
  const head = `${series.length} series, ${counted(total, 'point')}.`;
  return [head, ...parts].join(' ');
}
