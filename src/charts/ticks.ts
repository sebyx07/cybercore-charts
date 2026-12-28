/**
 * CyberCore Charts - Axis Ticks
 * Ticks for axes whose domain follows the data without a zero baseline:
 * numbers of any magnitude, and calendar steps for dates.
 */

import { DEFAULT_PADDING } from '../constants';
import { widestText } from '../utils/format';
import { clamp, generateTicks, scale } from '../utils/math';

import type { AxisConfig, BaseChartOptions, ScaleFunction } from '../types';

export const TICK_FONT_SIZE = 11;
/** What the names left of a plot keep free: the gap to the axis, and to the edge of the chart */
export const NAME_GAP = 12;
/**
 * How much wider than textWidth() says a name can be: in JetBrains Mono, the font asked for first,
 * hinting can round the 6.6 pixels of a glyph up to 7
 */
export const ROUNDED = 7 / 6.6;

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
  return multiples(generateTicks(0, range / unit, count)[1] * unit, min, max);
}

/** How many ticks to ask for: no more than have room for their names, one under another */
export function ticksFor(length: number, count = 5, log = false): number {
  // 1, 2 and 5 are not evenly apart
  return clamp(count, 1, Math.max(1, length / (log ? 17 : 10)));
}

/** Digits of a round step, and of round numbers on a logarithmic axis */
const DIGITS = [1, 2, 5, 10];

/** Multiples of a step from `low` to `high` */
function multiples(step: number, low: number, high: number): number[] {
  step = Math.min(step, Number.MAX_VALUE);
  const first = Math.ceil(low / step - 1e-9);
  const ticks: number[] = [];
  // The smallest numbers there are have no step
  for (let i = 0; step > 0 && i <= (high - low) / step + 1; i++) {
    // 0.1 + 0.2 reads 0.3, and a time in milliseconds keeps all its digits
    const tick = Number(((first + i) * step).toPrecision(15));
    // Far from zero a step can be too small to change the number
    if (tick - high <= step * 1e-9 && tick !== ticks[ticks.length - 1]) {
      ticks.push(tick);
    }
  }
  return ticks;
}

/**
 * Round values that lie on an axis, whichever end it starts from.
 * @param range - Length of the data that niceExtent() rounded the ends up from
 */
export function ticksOn(
  min: number,
  max: number,
  count = 5,
  range = Math.abs(max - min)
): number[] {
  const [low, high] = [Math.min(min, max), Math.max(min, max)];
  if (!(range > 0) || !Number.isFinite(high - low)) {
    return low <= high ? [...new Set([low, high])] : [];
  }
  const stepOf = (length: number) => {
    const rough = length / clamp(count, 1, 1000);
    const unit = 10 ** Math.floor(Math.log10(rough));
    return (DIGITS.find((digit) => rough / unit <= digit) ?? 10) * unit;
  };
  const step = stepOf(high - low);
  // Rounded up, an axis can be long enough for a larger step, which its ends are not on
  const fits = [low, high].every((end) => Math.abs(end / step - Math.round(end / step)) < 1e-6);
  // Rounding adds two steps at most; an end that is further out was set
  const rounded = high - low <= range * (1 + 5 / count);
  return multiples(rounded && !fits ? stepOf(range) : step, low, high);
}

// ============================================================================
// Logarithmic axes
// ============================================================================

const exponent = (value: number) => Math.floor(Math.log10(value));
// Written as text: a power of ten that is multiplied out is a little off
const power = (digit: number, exp: number) => Number(`${digit}e${exp}`);
const inRange = (value: number) => clamp(value, Number.MIN_VALUE, Number.MAX_VALUE);

/** Position on a logarithmic axis; far beyond its low end for zero and less */
export function logScale(min: number, max: number, from: number, to: number): ScaleFunction {
  const [low, high] = [Math.log10(min), Math.log10(max)];
  return (value) => scale(Math.log10(inRange(value)), low, high, from, to);
}

/**
 * Range of a logarithmic axis: the bounds that are set and above zero, else 1, 2 or 5 times a
 * power of ten around positive data. Without any it runs from 1 to 100.
 */
export function logExtent(
  min: number,
  max: number,
  { min: from = 0, max: to = 0 }: AxisConfig
): [number, number] {
  [min, max] = min <= max ? [inRange(min), inRange(max)] : [1, 100];
  const [below, above] = [exponent(min), exponent(max)];
  let low = power(DIGITS.filter((digit) => power(digit, below) <= min).pop() ?? 1, below);
  let high = power(DIGITS.find((digit) => power(digit, above) >= max) ?? 10, above);
  if (low === high) {
    // A single value sits in the middle of the axis
    [low, high] = [low / 10, high * 10];
  }
  return [from > 0 ? from : inRange(low), to > 0 ? to : inRange(high)];
}

/** Powers of ten on a logarithmic axis, with 2 and 5 between a few of them, and every n-th of many */
export function logTicks(min: number, max: number, count = 5): number[] {
  const [low, high] = [inRange(Math.min(min, max)), inRange(Math.max(min, max))];
  const decades = Math.log10(high) - Math.log10(low);
  const most = Math.max(1, count) * 1.5;
  const digits = decades * 3 > most ? [1] : DIGITS.slice(0, 3);
  const every = Math.ceil(decades / most) || 1;
  const ticks: number[] = [];
  const last = Math.ceil(Math.log10(high));
  for (let exp = Math.floor(exponent(low) / every) * every; exp <= last; exp += every) {
    ticks.push(...digits.map((digit) => power(digit, exp)));
  }
  const shown = ticks.filter((tick) => tick > low * (1 - 1e-9) && tick < high * (1 + 1e-9));
  // On less than a few steps the axis is nearly even, and so are its ticks
  return shown.length >= Math.max(2, digits.length)
    ? shown
    : ticksOn(low, high, count).filter((tick) => tick > 0);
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
  const widest = widestText(names, TICK_FONT_SIZE);
  const fits = widest + NAME_GAP <= width / 3;
  return padding?.left ?? Math.max(standard, fits ? widest * ROUNDED + NAME_GAP : width / 3);
}

/**
 * Room of a name in the padding left of a plot, for fitLabel(). One that the page has set is taken
 * as it is: a name is not shortened for a pixel that only some fonts need.
 */
export function leftRoom(left: number, { padding }: BaseChartOptions): number {
  return padding?.left === undefined ? (left - NAME_GAP + 2) / ROUNDED : left - NAME_GAP;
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
  // On a logarithmic axis each has a magnitude of its own; even ticks grow from one to the next,
  // but the second is at most twice the first
  const grows = ticks[2] - ticks[1] > step * 1.5 || (ticks[0] > 0 && ticks[1] >= ticks[0] * 10);
  const own = grows && { maximumSignificantDigits: 3 };
  const write = (options: Intl.NumberFormatOptions) => {
    const number = new Intl.NumberFormat(locale, options);
    return ticks.map((tick) => format?.(tick) ?? number.format(tick));
  };
  const fits = (labels: string[], space: number) =>
    widestText(labels, TICK_FONT_SIZE) <= space && new Set(labels).size === ticks.length;

  const plain = write(own || { maximumFractionDigits: digits });
  if (fits(plain, room)) {
    return plain;
  }
  const shorter = (['compact', 'scientific'] as const)
    .map((notation) => write({ notation, ...(own || { maximumFractionDigits: 2 }) }))
    .find((labels) => fits(labels, reach));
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
    // The hour that the clocks skip in spring is the same moment as the one after it
    if (value >= min && value > (ticks[ticks.length - 1]?.value ?? -Infinity)) {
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
