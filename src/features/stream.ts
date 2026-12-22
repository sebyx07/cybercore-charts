/**
 * CyberCore Charts - Streaming
 */

/**
 * `data` with `items` at its end, cut to the latest `window` entries.
 * Returns a new array: `data` may belong to the caller.
 */
export function appendWindow<T>(data: T[], items: T | T[], window = 0): T[] {
  const next = data.concat(items);
  return window >= 1 ? next.slice(-window) : next;
}
