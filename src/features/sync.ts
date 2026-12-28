/**
 * CyberCore Charts - Linked Charts
 * Charts with the same `syncGroup` show the same x value.
 */

import type { DataPoint } from '../types';

/** From one x value to another; on an axis of categories also how far each end is moved from there */
export type SharedRange = [from: DataPoint['x'], to: DataPoint['x'], start?: number, end?: number];

/** A chart that can show an x value picked on another one */
export interface LinkedChart {
  /** Shows the cursor at `x`, or hides it for null */
  showLinkedX(x: DataPoint['x'] | null): void;
  /** Shows the x values between two of them, or all for null */
  showLinkedRange?(range: SharedRange | null): void;
  /** What it shows of the x axis: null for all, undefined when it cannot zoom */
  linkedRange?(): SharedRange | null | undefined;
}

const groups = new Map<string, Set<LinkedChart>>();

/** Adds a chart to a group, whose range it takes; returns the function that takes it out */
export function joinGroup(id: string, chart: LinkedChart): () => void {
  const group = groups.get(id) ?? new Set();
  const ranges = [...group].map((other) => other.linkedRange?.()).filter((r) => r !== undefined);
  // One that has no data there shows everything
  const range = ranges.find(Boolean) ?? ranges[0];
  groups.set(id, group.add(chart));
  if (range !== undefined) {
    chart.showLinkedRange?.(range);
  }
  return () => {
    group.delete(chart);
    if (group.size === 0) {
      groups.delete(id);
    }
  };
}

/** Shows an x value on every chart of a group */
export function shareX(id: string, x: DataPoint['x'] | null): void {
  groups.get(id)?.forEach((chart) => chart.showLinkedX(x));
}

/** Shows a range of x values on the other charts of a group that can zoom */
export function shareRange(id: string, from: LinkedChart, range: SharedRange | null): void {
  groups.get(id)?.forEach((chart) => chart !== from && chart.showLinkedRange?.(range));
}
