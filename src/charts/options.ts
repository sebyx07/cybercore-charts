/**
 * CyberCore Charts - Options
 */

import type { GlowConfig } from '../types';

/**
 * Options over their defaults. Groups such as `padding` or `xAxis` merge key by key, so an option
 * that sets one side of the padding keeps the others.
 */
export function mergeOptions<
  TDefaults extends object,
  TOptions extends { glow?: boolean | GlowConfig },
>(defaults: TDefaults, options: TOptions): TDefaults & TOptions {
  const merged: TDefaults & TOptions = { ...defaults, ...options };
  const given = new Map<string, unknown>(Object.entries(options));
  const groups: Array<[string, unknown]> = Object.entries(defaults);
  for (const [name, group] of groups) {
    if (group && typeof group === 'object' && !Array.isArray(group)) {
      Object.assign(merged, { [name]: Object.assign({}, group, given.get(name)) });
    }
  }
  if (typeof options.glow === 'object') {
    merged.glow = { enabled: true, ...options.glow };
  }
  return merged;
}
