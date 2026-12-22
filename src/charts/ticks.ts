/**
 * CyberCore Charts - Axis Ticks
 * Ticks for axes whose domain follows the data without a zero baseline:
 * numbers of any magnitude, and calendar steps for dates.
 */

import { DEFAULT_PADDING } from '../constants';
import { widestText } from '../utils/format';
import { clamp, generateTicks } from '../utils/math';

import type { AxisConfig, BaseChartOptions } from '../types';

export const TICK_FONT_SIZE = 11;
/** What the names left of a plot keep free: the gap to the axis, and to the edge of the chart */
export const NAME_GAP = 12;

/**
 * Multiples of a 1/2/5 step inside [min, max], about `count` of them. Unlike the ticks of
 * generateTicks they never leave the domain.
 */
export function ticksWithin(min: number, max: number, count: number): number[] {
  const range = max - min;
  if (!(range > 0) || !Number.isFinite(range)) {
    return [];
  }
  // The step is found on a range of 1 to 10 and scaled back
  const unit = 10 ** Math.floor(Math.log10(range));
  const steps = generateTicks(0, range / unit, count);
  const step = steps[1] * unit;
  const first = Math.ceil(min / step - 1e-9);
  const ticks: number[] = [];
  for (let i = 0; i <= steps.length; i++) {
    const tick = Number(((first + i) * step).toPrecision(12));
    if (tick > max + step * 1e-9) {
      break;
    }
    if (tick !== ticks[ticks.length - 1]) {
      ticks.push(tick);
    }
  }
  return ticks;
}

/** Round values of an axis that lie on it */
export function ticksOn(min: number, max: number, count?: number): number[] {
  return generateTicks(min, max, count).filter((tick) => tick >= min - 1e-9 && tick <= max + 1e-9);
}

/**
 * Padding left of a plot: what the page has set, else enough for the names drawn there, up to a
 * third of the chart.
 */
export function leftPadding(
  names: string[],
  { padding, width = 0 }: BaseChartOptions,
  standard: number = DEFAULT_PADDING.left
): number {
  const needed = widestText(names, TICK_FONT_SIZE) + NAME_GAP;
  return padding?.left ?? Math.max(standard, Math.min(needed, width / 3));
}

/**
 * Tick labels: what `format` returns, else the number with the decimals the step needs. Numbers
 * wider than `room` switch to compact ("1.2M") or scientific ("2E-9") notation, as long as no two
 * ticks then read the same.
 * @param reach - Room for the short forms where the padding can grow: "1.5M" is "1,5 Mio." in German
 */
export function tickLabels(
  ticks: number[],
  room: number,
  locale?: string,
  format?: (tick: number) => string | undefined,
  reach = room
): string[] {
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : Math.abs(ticks[0]) || 1;
  const digits = clamp(Math.ceil(-Math.log10(step) - 1e-9), ticks.length > 1 ? 0 : 2, 20);
  const write = (options: Intl.NumberFormatOptions) => {
    const number = new Intl.NumberFormat(locale, options);
    return ticks.map((tick) => format?.(tick) ?? number.format(tick));
  };
  const fits = (labels: string[], space: number) => widestText(labels, TICK_FONT_SIZE) <= space;

  const plain = write({ maximumFractionDigits: digits });
  if (fits(plain, room)) {
    return plain;
  }
  const shorter = (['compact', 'scientific'] as const)
    .map((notation) => write({ notation, maximumFractionDigits: 2 }))
    .find((labels) => fits(labels, reach) && new Set(labels).size === ticks.length);
  return shorter ?? plain;
}

/** Padding that short forms of large numbers may take, with twelve characters: "-12,5 Mio." fits */
const MAX_LEFT = 92;

/**
 * Labels of the values left of a plot; `padding` makes room for them where the page set none. An
 * axis without names has none, and its formatter is not called.
 */
export function leftLabels(
  ticks: number[],
  axis: AxisConfig,
  { padding, locale }: BaseChartOptions,
  standard: number = DEFAULT_PADDING.left,
  format = (tick: number) => axis.formatLabel?.(tick)
): string[] {
  const room = (left: number) => (padding?.left ?? left) - NAME_GAP;
  return axis.show && axis.showLabels
    ? tickLabels(ticks, room(standard), locale, format, room(MAX_LEFT))
    : [];
}

/** Drops the items that are not clear of the one kept before them */
export function apart<T>(items: T[], isClear: (kept: T, next: T) => boolean): T[] {
  const kept: T[] = [];
  for (const item of items) {
    if (kept.length === 0 || isClear(kept[kept.length - 1], item)) {
      kept.push(item);
    }
  }
  return kept;
}

// Position of a unit in the arguments of the Date constructor
const YEAR = 0;
const MONTH = 1;
const DAY = 2;
const HOUR = 3;
const MINUTE = 4;
const SECOND = 5;
const MILLISECOND = 6;

/** Calendar steps as [length in ms, unit, count] */
const TIME_STEPS: Array<[number, number, number]> = [
  [1, MILLISECOND, 1],
  [10, MILLISECOND, 10],
  [100, MILLISECOND, 100],
  [1e3, SECOND, 1],
  [5e3, SECOND, 5],
  [15e3, SECOND, 15],
  [3e4, SECOND, 30],
  [6e4, MINUTE, 1],
  [3e5, MINUTE, 5],
  [9e5, MINUTE, 15],
  [18e5, MINUTE, 30],
  [36e5, HOUR, 1],
  [108e5, HOUR, 3],
  [216e5, HOUR, 6],
  [432e5, HOUR, 12],
  [864e5, DAY, 1],
  [1728e5, DAY, 2],
  [6048e5, DAY, 7],
  [2592e6, MONTH, 1],
  [78624e5, MONTH, 3],
  [31536e6, YEAR, 1],
];

const TIME_FORMATS: Intl.DateTimeFormatOptions[] = [
  { year: 'numeric' },
  { month: 'short' },
  { month: 'short', day: 'numeric' },
  { hour: '2-digit', minute: '2-digit' },
  { hour: '2-digit', minute: '2-digit' },
  { hour: '2-digit', minute: '2-digit', second: '2-digit' },
  { minute: '2-digit', second: '2-digit' },
];

/**
 * Ticks on round local times (midnight, the first of a month, …) inside [min, max] epoch
 * milliseconds, about `count` of them, with labels as precise as the step.
 */
export function timeTicks(
  min: number,
  max: number,
  count: number,
  locale?: string
): Array<{ value: number; text: string }> {
  const range = max - min;
  if (!(range > 0) || Number.isNaN(new Date(min).getTime() + new Date(max).getTime())) {
    return [];
  }
  const rough = range / Math.max(1, count);
  const distance = ([length]: [number, ...unknown[]]) => Math.abs(Math.log(length / rough));
  const [length, unit, units] = TIME_STEPS.reduce((best, step) =>
    distance(step) < distance(best) ? step : best
  );
  // generateTicks rounds a step up; aiming lower lands on the nearest round number of years
  const every = unit === YEAR ? Math.max(1, generateTicks(0, rough / length / 1.5, 1)[1]) : units;

  // Floor the start of the domain to the unit, then to a multiple of the step
  const start = new Date(min);
  const parts = [
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
    start.getHours(),
    start.getMinutes(),
    start.getSeconds(),
    start.getMilliseconds(),
  ].map((part, i) => (i <= unit ? part : i === DAY ? 1 : 0));
  if (unit === DAY) {
    // Weeks start on Monday
    parts[DAY] -= every === 7 ? (start.getDay() + 6) % 7 : 0;
  } else {
    parts[unit] -= parts[unit] % every;
  }

  const format = new Intl.DateTimeFormat(locale, TIME_FORMATS[unit]);
  // Times say which day starts, months say which year it is
  const context = new Intl.DateTimeFormat(
    locale,
    unit === MONTH ? { month: 'short', year: 'numeric' } : TIME_FORMATS[DAY]
  );
  const ticks: Array<{ value: number; text: string }> = [];
  for (let i = 0; i <= count * 10; i++) {
    const date = new Date(
      parts[YEAR],
      parts[MONTH],
      parts[DAY],
      parts[HOUR],
      parts[MINUTE],
      parts[SECOND],
      parts[MILLISECOND]
    );
    const value = date.getTime();
    if (!(value <= max)) {
      break;
    }
    if (value >= min) {
      const turn =
        unit === MONTH
          ? ticks.length === 0 || date.getMonth() === 0
          : unit > DAY &&
            unit < SECOND &&
            date.getHours() + date.getMinutes() + date.getSeconds() === 0;
      const fraction =
        unit === MILLISECOND ? `.${String(date.getMilliseconds()).padStart(3, '0')}` : '';
      ticks.push({ value, text: (turn ? context : format).format(date) + fraction });
    }
    parts[unit] += every;
  }
  return ticks;
}
