/**
 * CyberCore Charts - Options
 */

import type { GlowConfig } from '../types';

/** Drops keys whose value is undefined, so an omitted option never overwrites a default */
export function definedOptions<TOptions extends object>(options: TOptions): TOptions {
  return Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined)
  ) as TOptions;
}

/**
 * Options over their defaults. Groups such as `padding` or `xAxis` merge key by key, so an option
 * that sets one side of the padding keeps the others. An option set to undefined has its default.
 */
export function mergeOptions<
  TDefaults extends object,
  TOptions extends { glow?: boolean | GlowConfig },
>(defaults: TDefaults, given: TOptions): TDefaults & TOptions {
  const options = definedOptions(given);
  const merged: TDefaults & TOptions = { ...defaults, ...options };
  for (const [name, group] of Object.entries(defaults) as Array<[keyof TOptions, unknown]>) {
    if (group && typeof group === 'object' && !Array.isArray(group)) {
      Object.assign(merged, { [name]: { ...group, ...definedOptions(options[name] ?? {}) } });
    }
  }
  if (typeof options.glow === 'object') {
    merged.glow = { enabled: true, ...options.glow };
  }
  return merged;
}
