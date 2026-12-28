/**
 * CyberCore Charts - Zoom
 * What a part of the x axis shows of a line, and where it is after new data.
 */

import type { Line, Spot } from './stack';
import type { Span, XAxis } from '../charts/xAxis';

/**
 * Lowest and highest value of a line in a view: of its points there, and where it crosses the edges
 * @param between - Value of the line at a share of the way between two points
 */
export function extentIn(
  edges: Span,
  line: Line,
  between: (a: number, b: number, share: number) => number
): [number, number] {
  let [min, max] = [Infinity, -Infinity];
  const add = (value: number) => {
    min = Math.min(min, value);
    max = Math.max(max, value);
  };
  let before: Spot | null = null;
  for (const spot of line) {
    if (spot && spot.x >= edges[0] && spot.x <= edges[1]) {
      add(spot.y);
    }
    for (const edge of edges) {
      if (spot && before && before.x < edge && spot.x > edge) {
        add(between(before.y, spot.y, (edge - before.x) / (spot.x - before.x)));
      }
    }
    before = spot;
  }
  return [min, max];
}

/** The part of a line in a view, with two more points on either side: a curve bends to them */
export function nearView([low, high]: Span, line: Line): Line {
  return line.filter((_, i) => {
    let [reaches, starts] = [false, false];
    for (let k = i - 2; k <= i + 2; k++) {
      const x = line[k]?.x ?? NaN;
      reaches ||= x >= low;
      starts ||= x <= high;
    }
    return reaches && starts;
  });
}

/**
 * Where a view is on the axis of new data. One of the newest data follows it. Any other one stays
 * on its values, and moves along the start of data that leaves there. NaN when its names are gone.
 */
export function followView(view: Span, before: XAxis, after: XAxis): Span {
  const [from, to] = view;
  const movedBy = (x: XAxis['values'][number]) => after.placeOf(x) - before.placeOf(x);
  let [start, end] = before.rangeOf(view).map(movedBy);
  const newest = before.values[before.values.length - 1];
  if (to === before.ends[1] && (after.half ? movedBy(newest) <= 0 : !before.half)) {
    start = end = after.ends[1] - before.ends[1];
  } else if (Number.isNaN(start) && before.indexOf(after.values[0]) > 0) {
    // Its first name left at the start of the axis
    start = end;
  }
  const behind = after.ends[0] - from - start;
  if (behind > 0 && behind < to - from) {
    start += behind;
    end += behind;
  }
  return [from + start, to + end];
}
