/**
 * CyberCore Charts - Options
 */

import { clamp } from '../utils/math';

import type { GlowConfig } from '../types';

/** Ticks on an axis at most, whatever is asked for */
const MAX_TICKS = 1000;

/** Drops keys whose value is undefined, so an omitted option never overwrites a default */
export function definedOptions<TOptions extends object>(options: TOptions): TOptions {
  return Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined)
  ) as TOptions;
}

/**
 * Options over their defaults. Groups such as `padding` or `xAxis` merge key by key, so an option
 * that sets one side of the padding keeps the others. An option set to undefined or NaN has its
 * default, and one in a group that is infinite too. No axis gets more ticks than it has pixels.
 */
export function mergeOptions<
  TDefaults extends object,
  TOptions extends { glow?: boolean | GlowConfig },
>(defaults: TDefaults, given: TOptions): TDefaults & TOptions {
  const options = definedOptions(given);
  const merged: TDefaults & TOptions = { ...defaults, ...options };
  // A chart whose padding follows its labels has none among its defaults
  const all = { padding: {}, ...defaults };
  for (const [name, group] of Object.entries(all) as Array<[keyof TOptions, unknown]>) {
    if (Number.isNaN(options[name])) {
      console.warn(`CyberCore Charts: "${String(name)}" is NaN, using its default`);
      Object.assign(merged, { [name]: group });
    } else if (group && typeof group === 'object' && !Array.isArray(group)) {
      const known = Object.entries(definedOptions(options[name] ?? {})).filter(
        ([key, value]) =>
          typeof value !== 'number' ||
          Number.isFinite(value) ||
          (key === 'ticks' && !Number.isNaN(value))
      );
      const whole: { ticks?: number } = { ...group, ...Object.fromEntries(known) };
      if (whole.ticks) {
        whole.ticks = clamp(whole.ticks, 0, MAX_TICKS);
      }
      Object.assign(merged, { [name]: whole });
    }
  }
  if (typeof options.glow === 'object') {
    merged.glow = { enabled: true, ...options.glow };
  }
  return merged;
}
