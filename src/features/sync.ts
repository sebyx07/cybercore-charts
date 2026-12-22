/**
 * CyberCore Charts - Linked Charts
 * Charts with the same `syncGroup` show the same x value.
 */

import type { DataPoint } from '../types';

/** A chart that can show an x value picked on another one */
export interface LinkedChart {
  /** Shows the cursor at `x`, or hides it for null */
  showLinkedX(x: DataPoint['x'] | null): void;
}

const groups = new Map<string, Set<LinkedChart>>();

/** Adds a chart to a group; returns the function that takes it out */
export function joinGroup(id: string, chart: LinkedChart): () => void {
  const group = groups.get(id) ?? new Set();
  groups.set(id, group.add(chart));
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
