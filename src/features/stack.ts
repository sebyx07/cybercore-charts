/**
 * CyberCore Charts - Stacking
 * Where each series of a stacked line chart starts and ends at every x value.
 */

import { hasValue, isPresent, xKey } from '../charts/series';
import { sum } from '../utils/math';

import type { DataPoint, DataSeries } from '../types';

/** A place on the line of a series: in the units of the axes, or on screen */
export interface Spot {
  x: number;
  y: number;
  /** What the area of a stack is filled down to */
  base?: number;
  /** The data point there; none where a stacked line only passes */
  datum?: DataPoint;
}

/** The line of a series, broken by null */
export type Line = Array<Spot | null>;

/** Value of a line at a share of the way between two points */
export type Between = (a: number, b: number, share: number) => number;

/** What is stacked at an x value */
export interface Sums {
  total: number;
  /** Without the signs: what a share is a share of */
  size: number;
  /** What each series counts with; undefined for nothing */
  parts: Array<number | undefined>;
}

/** Sums at each x value, by its key */
export type Totals = Map<string | number, Sums>;

export interface Stack {
  /** One per series, in the units of the axes */
  lines: Line[];
  totals: Totals;
}

/**
 * Stacks series on the x values of all of them. Positive values add up from zero, negative ones
 * down from it.
 * @param places - Where the x values are on the axis, in ascending order
 * @param between - What a series counts with where only others have a point
 * @param percent - Measure in shares of the stack instead of values
 * @param connect - Pass over missing values
 */
export function stackSeries(
  series: DataSeries[],
  xValues: Array<DataPoint['x']>,
  places: number[],
  between: Between,
  percent: boolean,
  connect: boolean
): Stack {
  const lines = series.map(({ data, visible }) => {
    const shown = visible === false ? [] : data.filter(isPresent);
    const points = new Map(shown.map((point) => [xKey(point.x), point]));
    const line: Line = places.map(() => null);
    let last = -1;
    xValues.forEach((x, i) => {
      const datum = points.get(xKey(x));
      if (hasValue(datum)) {
        const from = line[last];
        line[i] = { x: places[i], y: datum.y, base: 0, datum };
        // Between two points the series is as high as its line
        for (let k = last + 1; from && k < i; k++) {
          const share = (places[k] - from.x) / (places[i] - from.x);
          line[k] = { x: places[k], y: between(from.y, datum.y, share), base: 0 };
        }
        last = i;
      } else if (datum && !connect) {
        last = -1;
      }
    });
    return line;
  });

  const sides = lines.map(() => 0);
  const totals: Totals = new Map();
  xValues.forEach((x, i) => {
    const parts = lines.map((line) => line[i]?.y);
    const values = parts.map((part = 0) => part);
    const size = sum(values.map(Math.abs));
    const measure = (value: number) => (percent ? (value / (size || 1)) * 100 : value);
    const ends = [0, 0];
    lines.forEach((line, k) => {
      const spot = line[i];
      if (spot) {
        // A zero stays on the side its series is on
        const side = (sides[k] = values[k] ? Number(values[k] < 0) : sides[k]);
        spot.base = measure(ends[side]);
        spot.y = measure((ends[side] += values[k]));
      }
    });
    totals.set(xKey(x), { total: sum(values), size, parts });
  });
  return { lines, totals };
}
