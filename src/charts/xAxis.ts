/**
 * CyberCore Charts - X Axis
 * Where the x values of a line chart are. Numbers and dates are their own place; categories are
 * one apart, each in the middle of its own room.
 */

import { createLinearScale } from '../utils/math';

import { hasPlace, isPresent, xKey } from './series';

import type { AxisConfig, DataPoint, DataSeries, ScaleFunction } from '../types';

export type X = DataPoint['x'];

/** Two places on an axis, the lower one first */
export type Span = [number, number];

export const span = (a: number, b: number): Span => (a < b ? [a, b] : [b, a]);

/** The x values of some series; new data makes a new one */
export class XAxis {
  /** Distinct x values, in the order of the axis */
  readonly values: X[] = [];
  /** Place of each value */
  readonly places: number[];
  /** Half the room of a category; 0 for numbers and dates */
  readonly half: number;
  readonly ends: Span;
  /** Whether it runs from its high end to the low one */
  readonly flipped: boolean;
  /** Position of each category */
  private readonly indices = new Map<string | number, number>();

  constructor(
    readonly series: DataSeries[],
    { min, max }: AxisConfig = {}
  ) {
    const { indices } = this;
    for (const { data } of series) {
      for (const point of data) {
        if (isPresent(point) && hasPlace(point.x)) {
          const key = xKey(point.x);
          if (!indices.has(key)) {
            indices.set(key, indices.size);
            this.values.push(point.x);
          }
        }
      }
    }
    const [first] = this.values;
    this.half = typeof first === 'number' || first instanceof Date ? 0 : 0.5;
    if (!this.half) {
      // In order, whatever series they come from
      this.values = this.values
        .filter((x) => Number.isFinite(this.placeOf(x)))
        .sort((a, b) => this.placeOf(a) - this.placeOf(b));
    }
    const places = (this.places = this.values.map((x) => this.placeOf(x)));
    let [low, high] = [0, places.length || 1];
    if (!this.half) {
      [low, high] = [min ?? places[0], max ?? places[high - 1]];
      if (low === high) {
        // A single x value sits in the middle of the axis
        low -= 1;
        high += 1;
      }
    }
    this.flipped = low > high;
    this.ends = span(low, high);
  }

  /** Position among the values; -1 for one that is not there */
  indexOf(x: X): number {
    return this.places.indexOf(this.placeOf(x));
  }

  /** NaN for a name that is not there, or without a number */
  placeOf(x: X): number {
    if (this.half) {
      return (this.indices.get(xKey(x)) ?? NaN) + this.half;
    }
    return typeof x === 'string' ? NaN : Number(x);
  }

  /** First and last x value of a span */
  rangeOf([from, to]: Span): [X, X] {
    if (this.half) {
      const names = this.values.filter((_, i) => this.places[i] >= from && this.places[i] <= to);
      return [names[0], names[names.length - 1]];
    }
    return this.values[0] instanceof Date ? [new Date(from), new Date(to)] : [from, to];
  }

  /** Places in pixels, when a span fills a width */
  scale([low, high]: Span, width: number): ScaleFunction {
    const ends: Span = this.flipped ? [high, low] : [low, high];
    return createLinearScale(...ends, 0, width);
  }

  /** The part of a span that is on the axis; null for all of the axis, or when nothing is left */
  cut([from, to]: Span): Span | null {
    const [low, high] = this.ends;
    const cut: Span = [Math.max(low, from), Math.min(high, to)];
    return cut[0] < cut[1] && (from > low || to < high) ? cut : null;
  }
}
