/**
 * CyberCore Charts - Timeline Layout
 * Moments, durations, rows and shapes of a timeline: pure functions without a DOM.
 */

import { clamp, round } from '../utils/math';

/** Last moment a date can hold */
export const MAX_TIME = 864e13;
export const DAY = 864e5;

/** Epoch milliseconds or the number itself; NaN for what is no moment */
export function toTime(value: unknown): number {
  if (typeof value === 'string') {
    // The language reads a day without a time as UTC, which is the evening before in America
    return Date.parse(/^\d{4}(-\d\d){0,2}$/.test(value) ? `${value}T00:00` : value);
  }
  const time = value instanceof Date ? value.getTime() : value;
  return typeof time === 'number' && Number.isFinite(time) ? time : NaN;
}

const UNITS = [
  ['day', DAY],
  ['hour', 36e5],
  ['minute', 6e4],
  ['second', 1e3],
  ['millisecond', 1],
] as const;

const formats = new Map<string, Intl.NumberFormat>();

/** Text of the time between two moments in its two largest units: "1h 28m" */
export function durationText(start: number, end: number, locale?: string): string {
  let length = end - start;
  // The day that clocks change on has 23 or 25 hours, and is one day all the same
  const [from, to] = [start, end].map((time) => new Date(time).getTimezoneOffset());
  const onCalendar = length + (from - to) * 6e4;
  if (onCalendar >= DAY) {
    length = onCalendar;
  }
  let largest = UNITS.findIndex(([, size]) => length >= size);
  if (largest < 0) {
    largest = UNITS.length - 1;
  }
  const [, smallest] = UNITS[Math.min(largest + 1, UNITS.length - 1)];
  let rest = Math.round(length / smallest) * smallest;
  if (largest > 0 && rest >= UNITS[largest - 1][1]) {
    // 59 minutes and 59.9 seconds round to an hour, not to 60 minutes
    largest--;
  }
  const parts: string[] = [];
  for (const [unit, size] of UNITS.slice(largest, largest + 2)) {
    const count = Math.floor(rest / size);
    rest -= count * size;
    if (count > 0) {
      const key = `${locale} ${unit}`;
      const format =
        formats.get(key) ??
        new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'narrow' });
      formats.set(key, format);
      parts.push(format.format(count));
    }
  }
  return parts.join(' ');
}

// ============================================================================
// Rows
// ============================================================================

type Entry = [key: number, row: number];

/** Adds to a binary heap, smallest key first */
function push(heap: Entry[], entry: Entry): void {
  let at = heap.push(entry) - 1;
  while (at > 0) {
    const parent = (at - 1) >> 1;
    if (heap[parent][0] <= entry[0]) {
      break;
    }
    heap[at] = heap[parent];
    at = parent;
  }
  heap[at] = entry;
}

/** Takes the entry with the smallest key; the heap has one */
function pop(heap: Entry[]): Entry {
  const [top] = heap;
  const last = heap.pop() as Entry;
  let at = 0;
  while (heap.length > 0) {
    let child = at * 2 + 1;
    if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) {
      child++;
    }
    if (child >= heap.length || last[0] <= heap[child][0]) {
      heap[at] = last;
      break;
    }
    heap[at] = heap[child];
    at = child;
  }
  return top;
}

/**
 * Row of each span, so that no two spans in a row overlap; as few rows as that takes, the first ones
 * first. Spans that only touch share a row. A sweep over the starts, O(n log n)
 */
export function assignRows(spans: Array<[start: number, end: number]>): number[] {
  const rows: number[] = [];
  const busy: Entry[] = [];
  const free: Entry[] = [];
  let count = 0;
  const order = spans.map((_, i) => i).sort((a, b) => spans[a][0] - spans[b][0] || a - b);
  for (const i of order) {
    const [start, end] = spans[i];
    while (busy.length > 0 && busy[0][0] <= start + 1e-6) {
      const [, row] = pop(busy);
      push(free, [row, row]);
    }
    rows[i] = free.length > 0 ? pop(free)[1] : count++;
    push(busy, [end, rows[i]]);
  }
  return rows;
}

// ============================================================================
// Shapes
// ============================================================================

export interface BarShape {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The item goes on beyond the start or the end of the axis: that side is a point */
  cutStart: boolean;
  cutEnd: boolean;
  /** Still running: a straight end, for the live edge */
  open: boolean;
}

/** Path of a bar: one corner cut off, or all of them rounded */
export function barPath(
  { x, y, width, height, cutStart, cutEnd, open }: BarShape,
  radius: number
): string {
  const n = (value: number) => round(value, 2);
  const [right, bottom, middle] = [x + width, y + height, y + height / 2];
  const point = Math.min(6, width / 3, height / 2);
  const cut = Math.min(7, width / 6, height / 3);
  const r = clamp(radius, 0, Math.min(width, height) / 2);
  const arc = (dx: number, dy: number) => (r > 0 ? `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}` : '');

  const start = cutStart ? point : r;
  let path = `M${n(x + start)} ${n(y)}`;
  if (cutEnd) {
    path += `H${n(right - point)}L${n(right)} ${n(middle)}L${n(right - point)} ${n(bottom)}`;
  } else if (open) {
    path += `H${n(right)}V${n(bottom)}`;
  } else if (r > 0) {
    path += `H${n(right - r)}${arc(r, r)}V${n(bottom - r)}${arc(-r, r)}`;
  } else {
    path += `H${n(right - cut)}L${n(right)} ${n(y + cut)}V${n(bottom)}`;
  }
  path += `H${n(x + start)}`;
  if (cutStart) {
    path += `L${n(x)} ${n(middle)}`;
  } else if (r > 0) {
    path += `${arc(-r, -r)}V${n(y + r)}${arc(r, -r)}`;
  }
  return `${path}Z`;
}
