/**
 * CyberCore Charts - Sankey Labels
 * Finds a free place for the name and the value of each node
 */

import { clamp } from '../utils/math';

import type { Area, PlacedFlow } from './sankey-layout';

export const NAME_SIZE = 12;
export const VALUE_SIZE = 11;
const LINE_GAP = 3;
/** Between a bar and its label, along the flow */
export const LABEL_GAP = 8;
/** Shortest piece of a name worth drawing: about three letters and the ellipsis */
const MIN_WIDTH = NAME_SIZE * 2.4;

/** Widths of a node's name and value; a value of no width is not drawn */
export interface LabelWidths {
  name: number;
  value: number;
}

export interface LabelSpot {
  box: Area;
  /** 1 after the bar, -1 before it */
  side: number;
  /** Room for the name, less than its width when it has to be shortened */
  nameWidth: number;
  hasValue: boolean;
}

export interface LabelLayout {
  columnOf: number[];
  plot: Area;
  vertical: boolean;
  /** Room beside the flow for the labels of the first and the last column; 0 puts them over it */
  outside: readonly [first: number, last: number];
}

export function labelHeight(hasValue: boolean): number {
  return NAME_SIZE + (hasValue ? LINE_GAP + VALUE_SIZE : 0);
}

function overlaps(a: Area, b: Area): boolean {
  return (
    a.along < b.along + b.length &&
    b.along < a.along + a.length &&
    a.across < b.across + b.breadth &&
    b.across < a.across + a.breadth
  );
}

function isInside(area: Area, plot: Area): boolean {
  // Room for a label is the sum of its parts, which rounding may miss
  const within = (start: number, size: number, from: number, room: number) =>
    start >= from - 0.01 && start + size <= from + room + 0.01;
  return (
    within(area.along, area.length, plot.along, plot.length) &&
    within(area.across, area.breadth, plot.across, plot.breadth)
  );
}

/**
 * Places labels in the given order of nodes: after the bar, or before it in the last column. Where
 * name and value have no free place the value goes, then the name is shortened. A label that never
 * fits stays undefined. O(n) per node: each place is compared with every bar and label.
 */
export function placeLabels(
  order: number[],
  widths: LabelWidths[],
  { nodes, nodeWidth, pitch }: PlacedFlow,
  { columnOf, plot, vertical, outside }: LabelLayout
): Array<LabelSpot | undefined> {
  const last = columnOf.reduce((max, column) => Math.max(max, column), 0);
  const distance = vertical ? LABEL_GAP / 2 : LABEL_GAP;
  const taken = nodes.map(([along, across, size]): Area => ({
    along,
    across,
    length: nodeWidth,
    breadth: size,
  }));
  const spots: Array<LabelSpot | undefined> = [];
  for (const node of order) {
    const [along, across, size] = nodes[node];
    const { name, value } = widths[node];
    const isFirst = columnOf[node] === 0;
    const isLast = columnOf[node] === last;
    const beside = isFirst && last > 0 ? outside[0] : isLast ? outside[1] : 0;
    const room = vertical ? size : (beside || pitch - nodeWidth - LABEL_GAP) - LABEL_GAP;
    const sides = beside ? [isFirst ? -1 : 1] : isLast && last > 0 ? [-1] : [1, -1];
    // Beside the flow, a label also clears the links that turn back around the outer column
    const start = beside ? plot.along + beside : along;
    const end = beside ? plot.along + plot.length - beside : along + nodeWidth;
    const names = name > room && room >= MIN_WIDTH ? [name, room] : [name];
    const spot = names
      .flatMap((nameWidth) =>
        sides.flatMap((side) =>
          [value > 0, false].map((hasValue): LabelSpot => {
            const extent = [Math.max(nameWidth, hasValue ? value : 0), labelHeight(hasValue)];
            const [length, breadth] = vertical ? extent.reverse() : extent;
            const box = {
              along: side < 0 ? start - distance - length : end + distance,
              across: clamp(
                across + (size - breadth) / 2,
                plot.across,
                plot.across + plot.breadth - breadth
              ),
              length,
              breadth,
            };
            return { box, side, nameWidth, hasValue };
          })
        )
      )
      .find(({ box }) => isInside(box, plot) && !taken.some((other) => overlaps(box, other)));
    if (spot) {
      taken.push(spot.box);
    }
    spots[node] = spot;
  }
  return spots;
}
